package com.quickbite.order.service;

import com.quickbite.common.dto.PageResponse;
import com.quickbite.common.exception.ApiException;
import com.quickbite.common.security.AuthenticatedUser;
import com.quickbite.order.client.PaymentClient;
import com.quickbite.order.client.PaymentClient.ChargeCommand;
import com.quickbite.order.client.RestaurantClient;
import com.quickbite.order.client.RestaurantClient.Quote;
import com.quickbite.order.domain.Order;
import com.quickbite.order.domain.OrderItem;
import com.quickbite.order.domain.OrderStatus;
import com.quickbite.order.dto.OrderDtos.*;
import com.quickbite.order.repository.OrderRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.*;

/**
 * Order orchestration (saga style):
 * <ol>
 *   <li>price the cart from trusted restaurant-service data (never from the client)</li>
 *   <li>persist the order as PENDING_PAYMENT</li>
 *   <li>call payment-service (idempotent) - on success PLACED, on decline PAYMENT_FAILED</li>
 *   <li>restaurant accepts / rejects; rejection or cancellation triggers a compensating refund</li>
 * </ol>
 * Remote calls are never made inside a database transaction (short transactions, no pool starvation under load).
 */
@Service
public class OrderService {

    private static final Logger log = LoggerFactory.getLogger(OrderService.class);
    static final Set<OrderStatus> ACTIVE = EnumSet.of(OrderStatus.PLACED, OrderStatus.ACCEPTED, OrderStatus.PREPARING, OrderStatus.OUT_FOR_DELIVERY);
    static final Set<OrderStatus> REVENUE = EnumSet.of(OrderStatus.PLACED, OrderStatus.ACCEPTED, OrderStatus.PREPARING, OrderStatus.OUT_FOR_DELIVERY, OrderStatus.DELIVERED);
    static final Set<OrderStatus> RESTAURANT_TARGETS = EnumSet.of(OrderStatus.ACCEPTED, OrderStatus.REJECTED, OrderStatus.PREPARING,
            OrderStatus.OUT_FOR_DELIVERY, OrderStatus.DELIVERED, OrderStatus.CANCELLED);
    private static final Set<OrderStatus> INBOX = EnumSet.complementOf(EnumSet.of(OrderStatus.PENDING_PAYMENT, OrderStatus.PAYMENT_FAILED));

    private final OrderRepository orders;
    private final RestaurantClient restaurants;
    private final PaymentClient payments;
    private final PromoService promos;
    private final TransactionTemplate tx;

    public OrderService(OrderRepository orders, RestaurantClient restaurants, PaymentClient payments,
                        PromoService promos, PlatformTransactionManager txManager) {
        this.orders = orders;
        this.restaurants = restaurants;
        this.payments = payments;
        this.promos = promos;
        this.tx = new TransactionTemplate(txManager);
    }

    // ---- place order ----------------------------------------------------------------------------------------------

    public OrderDto placeOrder(PlaceOrderRequest req, AuthenticatedUser user, String token) {
        if (req.idempotencyKey() != null && !req.idempotencyKey().isBlank()) {
            Optional<Order> replay = orders.findByIdempotencyKey(req.idempotencyKey());
            if (replay.isPresent()) {
                if (!replay.get().getCustomerId().equals(user.userId())) {
                    throw ApiException.conflict("Idempotency key belongs to another customer");
                }
                return read(replay.get().getId());
            }
        }

        Map<Long, Integer> qty = new LinkedHashMap<>();
        req.items().forEach(l -> qty.merge(l.menuItemId(), l.quantity(), Integer::sum));
        if (qty.values().stream().anyMatch(q -> q > 50)) throw ApiException.badRequest("Maximum 50 of one item per order");

        Quote quote = restaurants.quote(token, req.restaurantId(), new ArrayList<>(qty.keySet()));
        if (!quote.open()) throw ApiException.conflict(quote.restaurantName() + " is currently closed");

        List<OrderItem> lines = new ArrayList<>();
        BigDecimal running = BigDecimal.ZERO;
        for (var item : quote.items()) {
            if (!item.available()) throw ApiException.conflict("'" + item.name() + "' is sold out right now");
            int q = qty.get(item.id());
            OrderItem oi = new OrderItem();
            oi.setMenuItemId(item.id());
            oi.setName(item.name());
            oi.setUnitPrice(item.price());
            oi.setQuantity(q);
            oi.setLineTotal(item.price().multiply(BigDecimal.valueOf(q)));
            running = running.add(oi.getLineTotal());
            lines.add(oi);
        }
        final BigDecimal subtotal = running;
        BigDecimal discount = promos.discount(req.promoCode(), subtotal);
        BigDecimal total = subtotal.add(quote.deliveryFee()).subtract(discount).max(BigDecimal.ZERO);

        Long orderId = tx.execute(s -> {
            Order o = new Order();
            o.setCustomerId(user.userId());
            o.setCustomerName(user.name());
            o.setRestaurantId(quote.restaurantId());
            o.setRestaurantName(quote.restaurantName());
            o.setRestaurantOwnerId(quote.ownerId());
            o.setSubtotal(subtotal);
            o.setDeliveryFee(quote.deliveryFee());
            o.setDiscount(discount);
            o.setTotal(total);
            o.setPromoCode(discount.signum() > 0 ? req.promoCode().trim().toUpperCase() : null);
            o.setDeliveryAddress(req.deliveryAddress().trim());
            o.setNotes(req.notes());
            o.setPaymentMethod(req.paymentMethod().name());
            o.setIdempotencyKey(req.idempotencyKey() == null || req.idempotencyKey().isBlank() ? null : req.idempotencyKey());
            o.setEstimatedDeliveryAt(Instant.now().plus(Duration.ofMinutes(quote.avgDeliveryMinutes() + 10L)));
            lines.forEach(o::addItem);
            o.moveTo(OrderStatus.PENDING_PAYMENT, user.name(), "Order created, awaiting payment");
            orders.saveAndFlush(o);
            o.setOrderNumber("QB" + (10000 + o.getId()));
            return o.getId();
        });

        PaymentClient.Payment paid;
        try {
            paid = payments.charge(token, new ChargeCommand(orderId, total, req.paymentMethod().name(), req.upiId(), req.cardNumber(), "order-" + orderId));
        } catch (RuntimeException e) {
            markPaymentFailed(orderId, e instanceof ApiException ? e.getMessage() : "Payment could not be completed");
            throw e;
        }

        try {
            return tx.execute(s -> {
                Order o = find(orderId);
                o.setPaymentStatus(paid.status());
                o.setPaymentRef(paid.transactionRef());
                o.moveTo(OrderStatus.PLACED, "payment-service", "Payment " + paid.status().toLowerCase() + " (" + paid.transactionRef() + "). Waiting for the restaurant to accept");
                return OrderDto.from(o);
            });
        } catch (RuntimeException e) {
            log.error("Order {} could not be finalised after payment - issuing compensating refund", orderId, e);
            try {
                payments.refund(token, orderId);
            } catch (RuntimeException refundError) {
                log.error("COMPENSATION FAILED for order {} - manual refund required", orderId, refundError);
            }
            throw e;
        }
    }

    // ---- state transitions ----------------------------------------------------------------------------------------

    public OrderDto cancelByCustomer(Long id, String note, AuthenticatedUser user, String token) {
        return transition(id, OrderStatus.CANCELLED, note == null || note.isBlank() ? "Cancelled by customer" : note, user, token, true);
    }

    public OrderDto accept(Long id, AuthenticatedUser user, String token) {
        return transition(id, OrderStatus.ACCEPTED, "Restaurant accepted the order", user, token, false);
    }

    public OrderDto reject(Long id, String note, AuthenticatedUser user, String token) {
        return transition(id, OrderStatus.REJECTED, note == null || note.isBlank() ? "Restaurant could not take this order. Payment refunded" : note, user, token, false);
    }

    public OrderDto updateStatus(Long id, OrderStatus target, String note, AuthenticatedUser user, String token) {
        if (!RESTAURANT_TARGETS.contains(target)) {
            throw ApiException.badRequest("Restaurants can set: " + RESTAURANT_TARGETS);
        }
        return transition(id, target, note, user, token, false);
    }

    private record Snapshot(OrderStatus status, String paymentStatus) {
    }

    private OrderDto transition(Long id, OrderStatus target, String note, AuthenticatedUser actor, String token, boolean asCustomer) {
        Snapshot before = tx.execute(s -> {
            Order o = find(id);
            authorize(o, actor, asCustomer);
            if (asCustomer && o.getStatus() != OrderStatus.PLACED && !actor.isAdmin()) {
                throw ApiException.conflict("An order can only be cancelled before the restaurant accepts it");
            }
            if (!o.getStatus().canTransitionTo(target)) {
                throw ApiException.conflict("Cannot move order from " + o.getStatus() + " to " + target + ". Allowed: " + o.getStatus().next());
            }
            return new Snapshot(o.getStatus(), o.getPaymentStatus());
        });

        boolean refund = target.refundsOnEntry() && ("SUCCESS".equals(before.paymentStatus()) || "AUTHORIZED".equals(before.paymentStatus()));
        if (refund) {
            payments.refund(token, id); // idempotent, so a retry after a failure here is safe
        }

        return tx.execute(s -> {
            Order o = find(id);
            if (o.getStatus() != before.status()) {
                throw ApiException.conflict("Order was updated by someone else, please reload");
            }
            if (refund) o.setPaymentStatus("REFUNDED");
            o.moveTo(target, actor.name(), note);
            log.info("Order {} {} -> {} by {}", o.getOrderNumber(), before.status(), target, actor.email());
            return OrderDto.from(o);
        });
    }

    // ---- queries --------------------------------------------------------------------------------------------------

    @Transactional(readOnly = true)
    public OrderDto get(Long id, AuthenticatedUser user) {
        Order o = find(id);
        boolean allowed = user.isAdmin() || o.getCustomerId().equals(user.userId()) || o.getRestaurantOwnerId().equals(user.userId());
        if (!allowed) throw ApiException.forbidden("This order belongs to someone else");
        return OrderDto.from(o);
    }

    @Transactional(readOnly = true)
    public PageResponse<OrderDto> mine(AuthenticatedUser user, int page, int size) {
        return PageResponse.of(orders.findByCustomerId(user.userId(), pageable(page, size)), OrderDto::from);
    }

    @Transactional(readOnly = true)
    public PageResponse<OrderDto> incoming(AuthenticatedUser user, List<OrderStatus> statuses, int page, int size) {
        Set<OrderStatus> filter = statuses == null || statuses.isEmpty() ? INBOX : EnumSet.copyOf(statuses);
        var result = user.isAdmin() ? orders.findAll(pageable(page, size)) : orders.findByRestaurantOwnerIdAndStatusIn(user.userId(), filter, pageable(page, size));
        return PageResponse.of(result, OrderDto::from);
    }

    @Transactional(readOnly = true)
    public PageResponse<OrderDto> all(OrderStatus status, int page, int size) {
        var result = status == null ? orders.findAll(pageable(page, size)) : orders.findByStatus(status, pageable(page, size));
        return PageResponse.of(result, OrderDto::from);
    }

    @Transactional(readOnly = true)
    public Analytics analytics(AuthenticatedUser user) {
        List<Object[]> rows = user.isAdmin() ? orders.statsForAll() : orders.statsForOwner(user.userId());
        Map<OrderStatus, Long> byStatus = new EnumMap<>(OrderStatus.class);
        long total = 0, active = 0, delivered = 0, revenueOrders = 0;
        BigDecimal revenue = BigDecimal.ZERO;
        for (Object[] r : rows) {
            OrderStatus st = (OrderStatus) r[0];
            long count = ((Number) r[1]).longValue();
            byStatus.put(st, count);
            total += count;
            if (ACTIVE.contains(st)) active += count;
            if (st == OrderStatus.DELIVERED) delivered += count;
            if (REVENUE.contains(st)) {
                revenue = revenue.add(new BigDecimal(r[2].toString()));
                revenueOrders += count;
            }
        }
        var pageable = PageRequest.of(0, 5);
        List<Object[]> top = user.isAdmin() ? orders.topItemsForAll(REVENUE, pageable) : orders.topItemsForOwner(user.userId(), REVENUE, pageable);
        BigDecimal avg = revenueOrders == 0 ? BigDecimal.ZERO : revenue.divide(BigDecimal.valueOf(revenueOrders), 2, java.math.RoundingMode.HALF_UP);
        return new Analytics(total, active, delivered, revenue, avg, byStatus,
                top.stream().map(t -> new TopItem((String) t[0], ((Number) t[1]).longValue())).toList());
    }

    // ---- helpers --------------------------------------------------------------------------------------------------

    private OrderDto read(Long id) {
        return tx.execute(s -> OrderDto.from(find(id)));
    }

    private void markPaymentFailed(Long orderId, String reason) {
        tx.executeWithoutResult(s -> {
            Order o = find(orderId);
            o.setPaymentStatus("FAILED");
            o.moveTo(OrderStatus.PAYMENT_FAILED, "payment-service", reason);
        });
    }

    private Order find(Long id) {
        return orders.findById(id).orElseThrow(() -> ApiException.notFound("Order " + id + " not found"));
    }

    private static void authorize(Order o, AuthenticatedUser actor, boolean asCustomer) {
        if (actor.isAdmin()) return;
        boolean ok = asCustomer ? o.getCustomerId().equals(actor.userId()) : o.getRestaurantOwnerId().equals(actor.userId());
        if (!ok) throw ApiException.forbidden(asCustomer ? "You can only cancel your own orders" : "This order belongs to another restaurant");
    }

    private static PageRequest pageable(int page, int size) {
        return PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 50), Sort.by(Sort.Direction.DESC, "createdAt").and(Sort.by(Sort.Direction.DESC, "id")));
    }
}
