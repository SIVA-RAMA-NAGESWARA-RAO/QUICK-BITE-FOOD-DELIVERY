package com.quickbite.payment;

import com.quickbite.common.model.Role;
import com.quickbite.common.security.AuthenticatedUser;
import com.quickbite.common.security.JwtTokenProvider;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PaymentApiIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired JwtTokenProvider jwt;

    private String bearer(long id, Role role) {
        return "Bearer " + jwt.generateAccessToken(new AuthenticatedUser(id, "u" + id + "@qb.com", "U" + id, role));
    }

    private String pay(long orderId, String method, String extra) {
        return "{\"orderId\":" + orderId + ",\"amount\":499.00,\"method\":\"" + method + "\"" + extra + "}";
    }

    @Test
    @DisplayName("card payment succeeds and is replayed idempotently")
    void cardSuccessAndIdempotency() throws Exception {
        String body = pay(1001, "CARD", ",\"cardNumber\":\"4242 4242 4242 4242\"");
        mvc.perform(post("/api/payments").header("Authorization", bearer(5, Role.CUSTOMER)).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.data.status").value("SUCCESS"))
                .andExpect(jsonPath("$.data.instrument").value("Card **** 4242"));
        mvc.perform(post("/api/payments").header("Authorization", bearer(5, Role.CUSTOMER)).contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.data.id").exists());
        mvc.perform(get("/api/payments/my").header("Authorization", bearer(5, Role.CUSTOMER)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalItems").value(1));
    }

    @Test
    @DisplayName("same idempotency key with another amount is a 409")
    void idempotencyConflict() throws Exception {
        mvc.perform(post("/api/payments").header("Authorization", bearer(6, Role.CUSTOMER)).contentType(MediaType.APPLICATION_JSON)
                .content(pay(1002, "COD", ""))).andExpect(status().isCreated()).andExpect(jsonPath("$.data.status").value("AUTHORIZED"));
        mvc.perform(post("/api/payments").header("Authorization", bearer(6, Role.CUSTOMER)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"orderId\":1002,\"amount\":10.00,\"method\":\"COD\"}")).andExpect(status().isConflict());
    }

    @Test
    @DisplayName("declined card is 402 and an invalid card number is 400")
    void declined() throws Exception {
        mvc.perform(post("/api/payments").header("Authorization", bearer(7, Role.CUSTOMER)).contentType(MediaType.APPLICATION_JSON)
                        .content(pay(1003, "CARD", ",\"cardNumber\":\"4000000000000002\"")))
                .andExpect(status().isPaymentRequired()).andExpect(jsonPath("$.code").value("PAYMENT_DECLINED"));
        mvc.perform(post("/api/payments").header("Authorization", bearer(7, Role.CUSTOMER)).contentType(MediaType.APPLICATION_JSON)
                .content(pay(1004, "CARD", ",\"cardNumber\":\"4242424242424241\""))).andExpect(status().isBadRequest());
        mvc.perform(post("/api/payments").header("Authorization", bearer(7, Role.CUSTOMER)).contentType(MediaType.APPLICATION_JSON)
                .content(pay(1005, "UPI", ",\"upiId\":\"nonsense\""))).andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("refund needs the internal key or ADMIN; second refund is a harmless replay")
    void refund() throws Exception {
        mvc.perform(post("/api/payments").header("Authorization", bearer(8, Role.CUSTOMER)).contentType(MediaType.APPLICATION_JSON)
                .content(pay(1006, "UPI", ",\"upiId\":\"asha@oksbi\""))).andExpect(status().isCreated());
        mvc.perform(post("/api/payments/order/1006/refund").header("Authorization", bearer(8, Role.CUSTOMER)))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/payments/order/1006/refund").header("Authorization", bearer(8, Role.CUSTOMER))
                        .header("X-Internal-Key", "quickbite-internal-key"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("REFUNDED"));
        mvc.perform(post("/api/payments/order/1006/refund").header("Authorization", bearer(1, Role.ADMIN)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("REFUNDED"));
    }

    @Test
    @DisplayName("RBAC: restaurant owners cannot pay; only admins see the ledger")
    void rbac() throws Exception {
        mvc.perform(post("/api/payments").header("Authorization", bearer(9, Role.RESTAURANT_OWNER)).contentType(MediaType.APPLICATION_JSON)
                .content(pay(1007, "COD", ""))).andExpect(status().isForbidden());
        mvc.perform(get("/api/payments").header("Authorization", bearer(5, Role.CUSTOMER))).andExpect(status().isForbidden());
        mvc.perform(get("/api/payments/summary").header("Authorization", bearer(1, Role.ADMIN))).andExpect(status().isOk());
        mvc.perform(get("/api/payments/order/1001").header("Authorization", bearer(77, Role.CUSTOMER))).andExpect(status().isForbidden());
    }
}
