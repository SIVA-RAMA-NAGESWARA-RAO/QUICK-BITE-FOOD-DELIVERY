package com.quickbite.order.domain;

import java.util.EnumSet;
import java.util.Set;

/**
 * Order lifecycle (state machine). Illegal jumps are rejected with HTTP 409.
 * <pre>
 * PENDING_PAYMENT -> PLACED | PAYMENT_FAILED
 * PLACED          -> ACCEPTED | REJECTED | CANCELLED (by customer)
 * ACCEPTED        -> PREPARING | CANCELLED
 * PREPARING       -> OUT_FOR_DELIVERY
 * OUT_FOR_DELIVERY-> DELIVERED
 * </pre>
 */
public enum OrderStatus {
    PENDING_PAYMENT, PAYMENT_FAILED, PLACED, ACCEPTED, REJECTED, PREPARING, OUT_FOR_DELIVERY, DELIVERED, CANCELLED;

    public Set<OrderStatus> next() {
        return switch (this) {
            case PENDING_PAYMENT -> EnumSet.of(PLACED, PAYMENT_FAILED);
            case PLACED -> EnumSet.of(ACCEPTED, REJECTED, CANCELLED);
            case ACCEPTED -> EnumSet.of(PREPARING, CANCELLED);
            case PREPARING -> EnumSet.of(OUT_FOR_DELIVERY);
            case OUT_FOR_DELIVERY -> EnumSet.of(DELIVERED);
            default -> EnumSet.noneOf(OrderStatus.class);
        };
    }

    public boolean canTransitionTo(OrderStatus target) {
        return next().contains(target);
    }

    public boolean isTerminal() {
        return next().isEmpty();
    }

    /** Moves that trigger a refund of money already collected. */
    public boolean refundsOnEntry() {
        return this == REJECTED || this == CANCELLED;
    }
}
