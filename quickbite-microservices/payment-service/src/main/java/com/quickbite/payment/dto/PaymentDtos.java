package com.quickbite.payment.dto;

import com.quickbite.payment.domain.Payment;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.Instant;

public final class PaymentDtos {

    private PaymentDtos() {
    }

    public record PaymentRequest(
            @NotNull Long orderId,
            @NotNull @DecimalMin(value = "1.00", message = "must be at least 1.00") @DecimalMax("200000.00") BigDecimal amount,
            @NotNull Payment.Method method,
            @Size(max = 60) String upiId,
            @Size(max = 25) String cardNumber,
            @Size(max = 80) String idempotencyKey) {
    }

    public record PaymentDto(Long id, Long orderId, Long userId, BigDecimal amount, Payment.Method method,
                             Payment.Status status, String transactionRef, String instrument, String failureReason,
                             Instant createdAt, Instant refundedAt) {
        public static PaymentDto from(Payment p) {
            return new PaymentDto(p.getId(), p.getOrderId(), p.getUserId(), p.getAmount(), p.getMethod(), p.getStatus(),
                    p.getTransactionRef(), p.getInstrument(), p.getFailureReason(), p.getCreatedAt(), p.getRefundedAt());
        }
    }

    public record Summary(long successful, long failed, long refunded, BigDecimal collected, BigDecimal refundedAmount) {
    }
}
