package com.quickbite.order;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.quickbite.common.exception.ApiException;
import com.quickbite.order.client.PaymentClient;
import com.quickbite.order.client.RestaurantClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

/**
 * Consumer side contract tests: they pin down the exact HTTP contract order-service expects from
 * payment-service and restaurant-service (path, headers, request body, response shape, error mapping).
 * If a provider changes its contract these tests fail before integration does.
 */
class ClientContractTest {

    private MockRestServiceServer server;
    private PaymentClient paymentClient;
    private RestaurantClient restaurantClient;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
        ObjectMapper mapper = new ObjectMapper();
        paymentClient = new PaymentClient(builder, mapper, "secret-key", "http://payment-service");
        restaurantClient = new RestaurantClient(builder, mapper, "http://restaurant-service");
    }

    @Test
    @DisplayName("PaymentClient.charge: POST /api/payments with bearer token + JSON body, parses envelope")
    void chargeContract() {
        server.expect(requestTo("http://payment-service/api/payments"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("Authorization", "Bearer tok"))
                .andExpect(jsonPath("$.orderId").value(42))
                .andExpect(jsonPath("$.amount").value(630.0))
                .andExpect(jsonPath("$.method").value("UPI"))
                .andExpect(jsonPath("$.idempotencyKey").value("order-42"))
                .andRespond(withSuccess("""
                        {"success":true,"message":"Payment processed","data":{"id":9,"orderId":42,"amount":630.00,
                         "method":"UPI","status":"SUCCESS","transactionRef":"TXNABC","extraField":"ignored"}}""", MediaType.APPLICATION_JSON));

        var p = paymentClient.charge("tok", new PaymentClient.ChargeCommand(42L, new BigDecimal("630.00"), "UPI", "a@oksbi", null, "order-42"));
        assertThat(p.status()).isEqualTo("SUCCESS");
        assertThat(p.transactionRef()).isEqualTo("TXNABC");
        server.verify();
    }

    @Test
    @DisplayName("PaymentClient.charge: 402 from provider becomes ApiException(402) with the provider's message")
    void chargeDeclined() {
        server.expect(requestTo("http://payment-service/api/payments")).andRespond(withStatus(HttpStatus.PAYMENT_REQUIRED)
                .contentType(MediaType.APPLICATION_JSON)
                .body("{\"success\":false,\"code\":\"PAYMENT_DECLINED\",\"message\":\"Payment declined: Insufficient funds\"}"));
        assertThatThrownBy(() -> paymentClient.charge("tok", new PaymentClient.ChargeCommand(1L, BigDecimal.TEN, "CARD", null, "4242424242424242", "order-1")))
                .isInstanceOfSatisfying(ApiException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.PAYMENT_REQUIRED);
                    assertThat(e.getMessage()).contains("Insufficient funds");
                });
    }

    @Test
    @DisplayName("PaymentClient.refund: sends the shared X-Internal-Key header")
    void refundContract() {
        server.expect(requestTo("http://payment-service/api/payments/order/7/refund"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("X-Internal-Key", "secret-key"))
                .andExpect(header("Authorization", "Bearer tok"))
                .andRespond(withSuccess("{\"success\":true,\"data\":{\"id\":1,\"orderId\":7,\"amount\":10,\"method\":\"UPI\",\"status\":\"REFUNDED\",\"transactionRef\":\"T\"}}", MediaType.APPLICATION_JSON));
        assertThat(paymentClient.refund("tok", 7L).status()).isEqualTo("REFUNDED");
    }

    @Test
    @DisplayName("RestaurantClient.quote: POST /internal/order-quote and maps menu items")
    void quoteContract() {
        server.expect(requestTo("http://restaurant-service/api/restaurants/internal/order-quote"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(jsonPath("$.restaurantId").value(3))
                .andExpect(jsonPath("$.itemIds[0]").value(11))
                .andRespond(withSuccess("""
                        {"success":true,"data":{"restaurantId":3,"restaurantName":"Fire & Dough","ownerId":2,"open":true,
                         "deliveryFee":39.00,"avgDeliveryMinutes":30,"items":[{"id":11,"restaurantId":3,"name":"Margherita",
                         "description":"x","price":329.00,"category":"Pizza","veg":true,"available":true,"imageUrl":null}]}}""", MediaType.APPLICATION_JSON));
        var q = restaurantClient.quote("tok", 3L, List.of(11L));
        assertThat(q.ownerId()).isEqualTo(2L);
        assertThat(q.items()).singleElement().satisfies(i -> assertThat(i.price()).isEqualByComparingTo("329.00"));
    }

    @Test
    @DisplayName("RestaurantClient.quote: 404 from provider is preserved")
    void quoteNotFound() {
        server.expect(requestTo("http://restaurant-service/api/restaurants/internal/order-quote"))
                .andRespond(withStatus(HttpStatus.NOT_FOUND).contentType(MediaType.APPLICATION_JSON)
                        .body("{\"success\":false,\"code\":\"NOT_FOUND\",\"message\":\"Restaurant 99 not found\"}"));
        assertThatThrownBy(() -> restaurantClient.quote("tok", 99L, List.of(1L)))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.NOT_FOUND));
    }
}
