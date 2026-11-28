package com.quickbite.payment.service;

import com.quickbite.common.dto.PageResponse;
import com.quickbite.common.exception.ApiException;
import com.quickbite.common.security.AuthenticatedUser;
import com.quickbite.payment.domain.Payment;
import com.quickbite.payment.domain.Payment.Method;
import com.quickbite.payment.domain.Payment.Status;
import com.quickbite.payment.dto.PaymentDtos.*;
import com.quickbite.payment.repository.PaymentRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Simulated payment gateway.
 * <ul>
 *   <li>Idempotent: the same idempotency key (default "order-{orderId}") never charges twice, so order-service can safely retry.</li>
 *   <li>CARD: Luhn validated. Card ending 0002 is declined, ending 9995 has insufficient funds. Use 4242 4242 4242 4242 to succeed.</li>
 *   <li>UPI: must look like name@bank. A handle starting with "fail" is declined.</li>
 *   <li>WALLET: balance is capped at 5,000. COD is authorised and collected by the rider.</li>
 * </ul>
 * Declines are persisted (audit trail) and reported as HTTP 402 to the caller.
 */
@Service
@Transactional(noRollbackFor = ApiException.class)
public class PaymentService {

    private static final Logger log = LoggerFactory.getLogger(PaymentService.class);
    private static final Pattern UPI = Pattern.compile("^[A-Za-z0-9._\\-]{2,}@[A-Za-z]{2,}$");

    private final PaymentRepository payments;

    public PaymentService(PaymentRepository payments) {
        this.payments = payments;
    }

    public PaymentDto charge(PaymentRequest req, AuthenticatedUser user) {
        String key = req.idempotencyKey() != null && !req.idempotencyKey().isBlank() ? req.idempotencyKey() : "order-" + req.orderId();

        Payment existing = payments.findByIdempotencyKey(key).orElse(null);
        if (existing != null) {
            if (!existing.getOrderId().equals(req.orderId()) || existing.getAmount().compareTo(req.amount()) != 0) {
                throw ApiException.conflict("Idempotency key was already used with a different order or amount");
            }
            if (existing.getStatus() != Status.FAILED) {
                return PaymentDto.from(existing); // replay: return the original result
            }
        }

        String instrument = validateInstrument(req);
        Payment p = existing != null ? existing : new Payment();
        p.setOrderId(req.orderId());
        p.setUserId(user.userId());
        p.setAmount(req.amount());
        p.setMethod(req.method());
        p.setIdempotencyKey(key);
        p.setInstrument(instrument);
        p.setTransactionRef("TXN" + UUID.randomUUID().toString().replace("-", "").substring(0, 14).toUpperCase());
        String decline = simulate(req);
        p.setFailureReason(decline);
        p.setStatus(decline != null ? Status.FAILED : req.method() == Method.COD ? Status.AUTHORIZED : Status.SUCCESS);
        try {
            payments.saveAndFlush(p);
        } catch (DataIntegrityViolationException race) {
            // two concurrent requests with the same key: return whichever won
            return PaymentDto.from(payments.findByIdempotencyKey(key).orElseThrow(() -> race));
        }
        log.info("Payment {} order={} method={} amount={} -> {}", p.getTransactionRef(), p.getOrderId(), p.getMethod(), p.getAmount(), p.getStatus());
        if (p.getStatus() == Status.FAILED) {
            throw new ApiException(HttpStatus.PAYMENT_REQUIRED, "PAYMENT_DECLINED", "Payment declined: " + decline);
        }
        return PaymentDto.from(p);
    }

    public PaymentDto refundByOrder(Long orderId) {
        List<Payment> list = payments.findByOrderIdOrderByCreatedAtDesc(orderId);
        if (list.isEmpty()) throw ApiException.notFound("No payment found for order " + orderId);
        Payment p = list.stream().filter(x -> x.getStatus() == Status.REFUNDED).findFirst()
                .orElseGet(() -> list.stream().filter(x -> x.getStatus() == Status.SUCCESS || x.getStatus() == Status.AUTHORIZED)
                        .findFirst().orElseThrow(() -> ApiException.conflict("Order " + orderId + " has no refundable payment")));
        if (p.getStatus() != Status.REFUNDED) { // idempotent: refunding twice is a no-op
            p.setStatus(Status.REFUNDED);
            p.setRefundedAt(Instant.now());
            log.info("Refunded {} for order {}", p.getTransactionRef(), orderId);
        }
        return PaymentDto.from(p);
    }

    @Transactional(readOnly = true)
    public PaymentDto forOrder(Long orderId, AuthenticatedUser user) {
        Payment p = payments.findByOrderIdOrderByCreatedAtDesc(orderId).stream().findFirst()
                .orElseThrow(() -> ApiException.notFound("No payment found for order " + orderId));
        if (!user.isAdmin() && !user.isOwner() && !p.getUserId().equals(user.userId())) {
            throw ApiException.forbidden("This payment belongs to another customer");
        }
        return PaymentDto.from(p);
    }

    @Transactional(readOnly = true)
    public PageResponse<PaymentDto> mine(Long userId, int page, int size) {
        return PageResponse.of(payments.findByUserId(userId, pageable(page, size)), PaymentDto::from);
    }

    @Transactional(readOnly = true)
    public PageResponse<PaymentDto> all(Status status, int page, int size) {
        var pg = status == null ? payments.findAll(pageable(page, size)) : payments.findByStatus(status, pageable(page, size));
        return PageResponse.of(pg, PaymentDto::from);
    }

    @Transactional(readOnly = true)
    public Summary summary() {
        long ok = payments.countByStatus(Status.SUCCESS) + payments.countByStatus(Status.AUTHORIZED);
        return new Summary(ok, payments.countByStatus(Status.FAILED), payments.countByStatus(Status.REFUNDED),
                payments.sumCollected(), payments.sumRefunded());
    }

    // ---- gateway simulation ---------------------------------------------------------------------------------------

    private static PageRequest pageable(int page, int size) {
        return PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100), Sort.by(Sort.Direction.DESC, "createdAt"));
    }

    /** Returns the masked instrument label, or throws 400 for malformed input. */
    static String validateInstrument(PaymentRequest req) {
        switch (req.method()) {
            case CARD -> {
                String digits = req.cardNumber() == null ? "" : req.cardNumber().replaceAll("[\\s-]", "");
                if (!digits.matches("\\d{13,19}") || !luhnValid(digits)) {
                    throw ApiException.badRequest("Card number is invalid");
                }
                return "Card **** " + digits.substring(digits.length() - 4);
            }
            case UPI -> {
                if (req.upiId() == null || !UPI.matcher(req.upiId().trim()).matches()) {
                    throw ApiException.badRequest("UPI id must look like name@bank");
                }
                String id = req.upiId().trim();
                int at = id.indexOf('@');
                return id.substring(0, Math.min(2, at)) + "***" + id.substring(at);
            }
            case WALLET -> {
                return "QuickBite Wallet";
            }
            default -> {
                return "Cash on delivery";
            }
        }
    }

    /** null = approved, otherwise the decline reason. */
    private static String simulate(PaymentRequest req) {
        return switch (req.method()) {
            case CARD -> {
                String d = req.cardNumber().replaceAll("[\\s-]", "");
                yield d.endsWith("0002") ? "Card declined by issuer" : d.endsWith("9995") ? "Insufficient funds" : null;
            }
            case UPI -> req.upiId().trim().toLowerCase().startsWith("fail") ? "UPI collect request rejected" : null;
            case WALLET -> req.amount().intValue() > 5000 ? "Insufficient wallet balance" : null;
            case COD -> null;
        };
    }

    static boolean luhnValid(String digits) {
        int sum = 0;
        boolean dbl = false;
        for (int i = digits.length() - 1; i >= 0; i--) {
            int n = digits.charAt(i) - '0';
            if (dbl) {
                n *= 2;
                if (n > 9) n -= 9;
            }
            sum += n;
            dbl = !dbl;
        }
        return sum % 10 == 0;
    }
}
