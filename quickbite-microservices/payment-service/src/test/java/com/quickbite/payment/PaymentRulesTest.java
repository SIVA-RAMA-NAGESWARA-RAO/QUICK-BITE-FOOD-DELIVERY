package com.quickbite.payment;

import com.quickbite.common.exception.ApiException;
import com.quickbite.payment.domain.Payment.Method;
import com.quickbite.payment.dto.PaymentDtos.PaymentRequest;
import com.quickbite.payment.service.PaymentService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Pure unit tests of the gateway simulation rules (no Spring context). */
class PaymentRulesTest {

    private static PaymentRequest card(String n) {
        return new PaymentRequest(1L, new BigDecimal("100"), Method.CARD, null, n, null);
    }

    @ParameterizedTest
    @CsvSource({"4242424242424242,true", "4000000000000002,true", "4242424242424241,false", "1234567812345678,false"})
    void luhn(String number, boolean valid) throws Exception {
        var m = PaymentService.class.getDeclaredMethod("luhnValid", String.class);
        m.setAccessible(true);
        assertThat((boolean) m.invoke(null, number)).isEqualTo(valid);
    }

    @Test
    void cardIsMaskedToLastFour() throws Exception {
        var m = PaymentService.class.getDeclaredMethod("validateInstrument", PaymentRequest.class);
        m.setAccessible(true);
        assertThat(m.invoke(null, card("4242 4242 4242 4242"))).isEqualTo("Card **** 4242");
    }

    @Test
    void malformedCardIsRejected() throws Exception {
        var m = PaymentService.class.getDeclaredMethod("validateInstrument", PaymentRequest.class);
        m.setAccessible(true);
        assertThatThrownBy(() -> m.invoke(null, card("abcd"))).hasCauseInstanceOf(ApiException.class);
    }
}
