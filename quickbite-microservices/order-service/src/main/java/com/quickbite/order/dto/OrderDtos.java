package com.quickbite.order.dto;

import com.quickbite.order.domain.Order;
import com.quickbite.order.domain.OrderStatus;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;

public final class OrderDtos {

    private OrderDtos() {
    }

    /** Mirrors payment-service's methods; kept as plain strings so the services stay loosely coupled. */
    public enum PaymentMethod { UPI, CARD, WALLET, COD }

    public record Line(@NotNull Long menuItemId, @NotNull @Min(1) @Max(20) Integer quantity) {
    }

    public record PlaceOrderRequest(
            @NotNull Long restaurantId,
            @NotEmpty @Size(max = 30) List<@Valid Line> items,
            @NotBlank @Size(min = 5, max = 300) String deliveryAddress,
            @NotNull PaymentMethod paymentMethod,
            @Size(max = 60) String upiId,
            @Size(max = 25) String cardNumber,
            @Size(max = 30) String promoCode,
            @Size(max = 300) String notes,
            @Size(max = 60) String idempotencyKey) {
    }

    public record StatusRequest(@NotNull OrderStatus status, @Size(max = 240) String note) {
    }

    public record ReasonRequest(@Size(max = 240) String note) {
    }

    public record PromoValidateRequest(@NotBlank String code, @NotNull @DecimalMin("0.00") BigDecimal subtotal) {
    }

    public record PromoResult(String code, String description, BigDecimal discount, BigDecimal subtotal) {
    }

    public record ItemDto(Long menuItemId, String name, BigDecimal unitPrice, int quantity, BigDecimal lineTotal) {
    }

    public record EventDto(OrderStatus status, String actor, String note, Instant at) {
    }

    public record OrderDto(Long id, String orderNumber, OrderStatus status, Long customerId, String customerName,
                           Long restaurantId, String restaurantName, List<ItemDto> items, BigDecimal subtotal,
                           BigDecimal deliveryFee, BigDecimal discount, BigDecimal total, String promoCode,
                           String deliveryAddress, String notes, String paymentMethod, String paymentStatus,
                           String paymentRef, Instant estimatedDeliveryAt, Instant createdAt, Instant updatedAt,
                           List<EventDto> timeline, List<OrderStatus> nextStatuses) {

        public static OrderDto from(Order o) {
            return new OrderDto(o.getId(), o.getOrderNumber(), o.getStatus(), o.getCustomerId(), o.getCustomerName(),
                    o.getRestaurantId(), o.getRestaurantName(),
                    o.getItems().stream().map(i -> new ItemDto(i.getMenuItemId(), i.getName(), i.getUnitPrice(), i.getQuantity(), i.getLineTotal())).toList(),
                    o.getSubtotal(), o.getDeliveryFee(), o.getDiscount(), o.getTotal(), o.getPromoCode(),
                    o.getDeliveryAddress(), o.getNotes(), o.getPaymentMethod(), o.getPaymentStatus(), o.getPaymentRef(),
                    o.getEstimatedDeliveryAt(), o.getCreatedAt(), o.getUpdatedAt(),
                    o.getEvents().stream().map(e -> new EventDto(e.getStatus(), e.getActor(), e.getNote(), e.getCreatedAt())).toList(),
                    List.copyOf(o.getStatus().next()));
        }
    }

    public record TopItem(String name, long quantity) {
    }

    public record Analytics(long totalOrders, long activeOrders, long deliveredOrders, BigDecimal revenue,
                            BigDecimal averageOrderValue, Map<OrderStatus, Long> byStatus, List<TopItem> topItems) {
    }
}
