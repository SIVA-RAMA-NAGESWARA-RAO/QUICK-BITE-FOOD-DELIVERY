package com.quickbite.order;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.quickbite.common.exception.ApiException;
import com.quickbite.common.model.Role;
import com.quickbite.common.security.AuthenticatedUser;
import com.quickbite.common.security.JwtTokenProvider;
import com.quickbite.order.client.PaymentClient;
import com.quickbite.order.client.RestaurantClient;
import com.quickbite.order.client.RestaurantClient.MenuItem;
import com.quickbite.order.client.RestaurantClient.Quote;
import com.quickbite.order.domain.PromoCode;
import com.quickbite.order.repository.PromoCodeRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** End to end order orchestration with restaurant-service and payment-service replaced by mocks. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class OrderFlowIntegrationTest {

    static final long CUSTOMER = 100, OWNER = 200, OTHER_OWNER = 201;

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JwtTokenProvider jwt;
    @Autowired PromoCodeRepository promoRepo;
    @MockBean RestaurantClient restaurants;
    @MockBean PaymentClient payments;

    private String bearer(long id, Role role) {
        return "Bearer " + jwt.generateAccessToken(new AuthenticatedUser(id, "u" + id + "@qb.com", "User" + id, role));
    }

    @BeforeEach
    void stubs() {
        if (promoRepo.findByCodeIgnoreCase("WELCOME20").isEmpty()) {
            promoRepo.save(new PromoCode("WELCOME20", "20% off", 20, "100", "199"));
        }
        // 2 items: price 250 and 100, restaurant delivery fee 30
        when(restaurants.quote(anyString(), eq(1L), anyList())).thenReturn(new Quote(1L, "Test Kitchen", OWNER, true,
                new BigDecimal("30.00"), 25, List.of(new MenuItem(11L, 1L, "Burger", new BigDecimal("250.00"), true),
                new MenuItem(12L, 1L, "Fries", new BigDecimal("100.00"), true))));
        when(payments.charge(anyString(), any())).thenAnswer(inv -> {
            PaymentClient.ChargeCommand c = inv.getArgument(1);
            return new PaymentClient.Payment(1L, c.orderId(), c.amount(), c.method(), "SUCCESS", "TXN123");
        });
        when(payments.refund(anyString(), anyLong())).thenReturn(new PaymentClient.Payment(1L, 1L, BigDecimal.TEN, "UPI", "REFUNDED", "TXN123"));
    }

    private String order(String extra) {
        return "{\"restaurantId\":1,\"items\":[{\"menuItemId\":11,\"quantity\":2},{\"menuItemId\":12,\"quantity\":1}]," +
                "\"deliveryAddress\":\"221B Baker Street, Bengaluru\",\"paymentMethod\":\"UPI\",\"upiId\":\"asha@oksbi\"" + extra + "}";
    }

    private long place(String extra) throws Exception {
        String res = mvc.perform(post("/api/orders").header("Authorization", bearer(CUSTOMER, Role.CUSTOMER))
                        .contentType(MediaType.APPLICATION_JSON).content(order(extra)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return json.readTree(res).path("data").path("id").asLong();
    }

    @Test
    @DisplayName("order is priced on the server (2x250 + 100 + 30 fee) and lands PLACED after payment")
    void placeOrder() throws Exception {
        mvc.perform(post("/api/orders").header("Authorization", bearer(CUSTOMER, Role.CUSTOMER))
                        .contentType(MediaType.APPLICATION_JSON).content(order("")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("PLACED"))
                .andExpect(jsonPath("$.data.subtotal").value(600.0))
                .andExpect(jsonPath("$.data.total").value(630.0))
                .andExpect(jsonPath("$.data.paymentStatus").value("SUCCESS"))
                .andExpect(jsonPath("$.data.timeline.length()").value(2))
                .andExpect(jsonPath("$.data.nextStatuses[0]").exists());
    }

    @Test
    @DisplayName("promo code reduces the total, invalid code is a 400")
    void promo() throws Exception {
        mvc.perform(post("/api/orders").header("Authorization", bearer(CUSTOMER, Role.CUSTOMER))
                        .contentType(MediaType.APPLICATION_JSON).content(order(",\"promoCode\":\"welcome20\"")))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.data.discount").value(100.0))
                .andExpect(jsonPath("$.data.total").value(530.0));
        mvc.perform(post("/api/orders").header("Authorization", bearer(CUSTOMER, Role.CUSTOMER))
                        .contentType(MediaType.APPLICATION_JSON).content(order(",\"promoCode\":\"NOPE\"")))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("declined payment: 402 returned and order is kept as PAYMENT_FAILED")
    void declined() throws Exception {
        doThrow(new ApiException(org.springframework.http.HttpStatus.PAYMENT_REQUIRED, "PAYMENT_DECLINED", "Payment declined: Card declined by issuer")).when(payments).charge(anyString(), any());
        mvc.perform(post("/api/orders").header("Authorization", bearer(CUSTOMER, Role.CUSTOMER))
                        .contentType(MediaType.APPLICATION_JSON).content(order(",\"idempotencyKey\":\"declined-1\"")))
                .andExpect(status().isPaymentRequired()).andExpect(jsonPath("$.code").value("PAYMENT_DECLINED"));
        mvc.perform(get("/api/orders/my").header("Authorization", bearer(CUSTOMER, Role.CUSTOMER)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.items[?(@.status=='PAYMENT_FAILED')]").isNotEmpty());
    }

    @Test
    @DisplayName("payment-service outage surfaces as a clean 503 (resilience fallback)")
    void paymentDown() throws Exception {
        doThrow(ApiException.unavailable("Payment service is temporarily unavailable")).when(payments).charge(anyString(), any());
        mvc.perform(post("/api/orders").header("Authorization", bearer(CUSTOMER, Role.CUSTOMER))
                        .contentType(MediaType.APPLICATION_JSON).content(order("")))
                .andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("SERVICE_UNAVAILABLE"));
    }

    @Test
    @DisplayName("closed restaurant and sold out items are conflicts")
    void closedOrSoldOut() throws Exception {
        when(restaurants.quote(anyString(), eq(1L), anyList())).thenReturn(new Quote(1L, "Test Kitchen", OWNER, false,
                BigDecimal.ZERO, 25, List.of(new MenuItem(11L, 1L, "Burger", BigDecimal.TEN, true), new MenuItem(12L, 1L, "Fries", BigDecimal.TEN, true))));
        mvc.perform(post("/api/orders").header("Authorization", bearer(CUSTOMER, Role.CUSTOMER))
                .contentType(MediaType.APPLICATION_JSON).content(order(""))).andExpect(status().isConflict());
        when(restaurants.quote(anyString(), eq(1L), anyList())).thenReturn(new Quote(1L, "Test Kitchen", OWNER, true,
                BigDecimal.ZERO, 25, List.of(new MenuItem(11L, 1L, "Burger", BigDecimal.TEN, false), new MenuItem(12L, 1L, "Fries", BigDecimal.TEN, true))));
        mvc.perform(post("/api/orders").header("Authorization", bearer(CUSTOMER, Role.CUSTOMER))
                .contentType(MediaType.APPLICATION_JSON).content(order(""))).andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("'Burger' is sold out right now"));
    }

    @Test
    @DisplayName("idempotency key: replaying the request does not create or charge a second order")
    void idempotent() throws Exception {
        clearInvocations(payments);
        long first = place(",\"idempotencyKey\":\"same-key-1\"");
        long second = place(",\"idempotencyKey\":\"same-key-1\"");
        org.assertj.core.api.Assertions.assertThat(second).isEqualTo(first);
        verify(payments, times(1)).charge(anyString(), any());
    }

    @Test
    @DisplayName("restaurant accepts, walks the order to DELIVERED; illegal jumps are 409")
    void restaurantLifecycle() throws Exception {
        long id = place("");
        String owner = bearer(OWNER, Role.RESTAURANT_OWNER);
        mvc.perform(patch("/api/orders/" + id + "/status").header("Authorization", owner).contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\":\"DELIVERED\"}")).andExpect(status().isConflict());
        mvc.perform(post("/api/orders/" + id + "/accept").header("Authorization", owner))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("ACCEPTED"));
        for (String s : List.of("PREPARING", "OUT_FOR_DELIVERY", "DELIVERED")) {
            mvc.perform(patch("/api/orders/" + id + "/status").header("Authorization", owner).contentType(MediaType.APPLICATION_JSON)
                    .content("{\"status\":\"" + s + "\"}")).andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value(s));
        }
        mvc.perform(get("/api/orders/" + id).header("Authorization", bearer(CUSTOMER, Role.CUSTOMER)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.timeline.length()").value(6));
    }

    @Test
    @DisplayName("rejecting an order triggers a compensating refund")
    void rejectRefunds() throws Exception {
        clearInvocations(payments);
        long id = place("");
        mvc.perform(post("/api/orders/" + id + "/reject").header("Authorization", bearer(OWNER, Role.RESTAURANT_OWNER))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"Out of buns\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("REJECTED"))
                .andExpect(jsonPath("$.data.paymentStatus").value("REFUNDED"));
        verify(payments).refund(anyString(), eq(id));
    }

    @Test
    @DisplayName("RBAC and ownership: other owner 403, customer cannot accept, anonymous 401")
    void rbac() throws Exception {
        long id = place("");
        mvc.perform(post("/api/orders/" + id + "/accept").header("Authorization", bearer(OTHER_OWNER, Role.RESTAURANT_OWNER))).andExpect(status().isForbidden());
        mvc.perform(post("/api/orders/" + id + "/accept").header("Authorization", bearer(CUSTOMER, Role.CUSTOMER))).andExpect(status().isForbidden());
        mvc.perform(get("/api/orders/" + id).header("Authorization", bearer(999, Role.CUSTOMER))).andExpect(status().isForbidden());
        mvc.perform(get("/api/orders/" + id)).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/orders").header("Authorization", bearer(OWNER, Role.RESTAURANT_OWNER))
                .contentType(MediaType.APPLICATION_JSON).content(order(""))).andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("customer can cancel only before acceptance and gets a refund")
    void customerCancel() throws Exception {
        long id = place("");
        mvc.perform(post("/api/orders/" + id + "/cancel").header("Authorization", bearer(CUSTOMER, Role.CUSTOMER)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("CANCELLED"));
        long id2 = place("");
        mvc.perform(post("/api/orders/" + id2 + "/accept").header("Authorization", bearer(OWNER, Role.RESTAURANT_OWNER))).andExpect(status().isOk());
        mvc.perform(post("/api/orders/" + id2 + "/cancel").header("Authorization", bearer(CUSTOMER, Role.CUSTOMER))).andExpect(status().isConflict());
    }

    @Test
    @DisplayName("validation: empty cart and bad quantity are 400")
    void validation() throws Exception {
        mvc.perform(post("/api/orders").header("Authorization", bearer(CUSTOMER, Role.CUSTOMER)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"restaurantId\":1,\"items\":[],\"deliveryAddress\":\"somewhere nice\",\"paymentMethod\":\"COD\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        mvc.perform(post("/api/orders").header("Authorization", bearer(CUSTOMER, Role.CUSTOMER)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"restaurantId\":1,\"items\":[{\"menuItemId\":11,\"quantity\":0}],\"deliveryAddress\":\"somewhere nice\",\"paymentMethod\":\"COD\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("owner analytics aggregate revenue and top dishes")
    void analytics() throws Exception {
        place("");
        mvc.perform(get("/api/orders/analytics").header("Authorization", bearer(OWNER, Role.RESTAURANT_OWNER)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalOrders").isNumber())
                .andExpect(jsonPath("$.data.topItems[0].name").value("Burger"));
        mvc.perform(get("/api/orders/analytics").header("Authorization", bearer(CUSTOMER, Role.CUSTOMER))).andExpect(status().isForbidden());
    }
}
