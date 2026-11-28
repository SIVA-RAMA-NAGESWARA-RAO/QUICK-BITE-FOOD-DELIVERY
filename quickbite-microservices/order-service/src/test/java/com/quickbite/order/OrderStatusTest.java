package com.quickbite.order;

import com.quickbite.order.domain.OrderStatus;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;

class OrderStatusTest {

    @ParameterizedTest
    @CsvSource({
            "PENDING_PAYMENT,PLACED,true", "PENDING_PAYMENT,PAYMENT_FAILED,true",
            "PLACED,ACCEPTED,true", "PLACED,REJECTED,true", "PLACED,CANCELLED,true", "PLACED,DELIVERED,false",
            "ACCEPTED,PREPARING,true", "ACCEPTED,REJECTED,false", "PREPARING,OUT_FOR_DELIVERY,true",
            "PREPARING,CANCELLED,false", "OUT_FOR_DELIVERY,DELIVERED,true", "DELIVERED,PLACED,false",
            "REJECTED,ACCEPTED,false", "CANCELLED,PLACED,false"})
    void transitions(OrderStatus from, OrderStatus to, boolean allowed) {
        assertThat(from.canTransitionTo(to)).isEqualTo(allowed);
    }

    @Test
    void terminalStates() {
        assertThat(OrderStatus.DELIVERED.isTerminal()).isTrue();
        assertThat(OrderStatus.REJECTED.isTerminal()).isTrue();
        assertThat(OrderStatus.CANCELLED.isTerminal()).isTrue();
        assertThat(OrderStatus.PLACED.isTerminal()).isFalse();
    }

    @Test
    void onlyRejectAndCancelRefund() {
        for (OrderStatus s : OrderStatus.values()) {
            assertThat(s.refundsOnEntry()).isEqualTo(s == OrderStatus.REJECTED || s == OrderStatus.CANCELLED);
        }
    }
}
