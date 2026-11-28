package com.quickbite.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.quickbite.auth.domain.User;
import com.quickbite.auth.repository.UserRepository;
import com.quickbite.common.model.Role;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class AuthFlowIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired UserRepository users;
    @Autowired PasswordEncoder encoder;

    private static String accessToken;
    private static String refreshToken;

    private String body(String... kv) throws Exception {
        var m = new java.util.LinkedHashMap<String, Object>();
        for (int i = 0; i < kv.length; i += 2) m.put(kv[i], kv[i + 1]);
        return json.writeValueAsString(m);
    }

    @Test
    @Order(1)
    @DisplayName("register returns 201 with tokens and the chosen role")
    void register() throws Exception {
        MvcResult r = mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content(body("name", "Test User", "email", "test@qb.com", "password", "Passw0rdX", "role", "CUSTOMER")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.user.role").value("CUSTOMER"))
                .andReturn();
        JsonNode n = json.readTree(r.getResponse().getContentAsString()).path("data");
        accessToken = n.path("accessToken").asText();
        refreshToken = n.path("refreshToken").asText();
        assertThat(accessToken).isNotBlank();
    }

    @Test
    @Order(2)
    @DisplayName("duplicate e-mail is a 409 conflict")
    void duplicate() throws Exception {
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content(body("name", "Test User", "email", "TEST@qb.com", "password", "Passw0rdX", "role", "CUSTOMER")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CONFLICT"));
    }

    @Test
    @Order(3)
    @DisplayName("bean validation errors are a 400 with field messages")
    void validation() throws Exception {
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content(body("name", "A", "email", "not-an-email", "password", "weak", "role", "CUSTOMER")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.errors").isNotEmpty());
    }

    @Test
    @Order(4)
    @DisplayName("self-registering as ADMIN is forbidden")
    void adminBlocked() throws Exception {
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content(body("name", "Evil", "email", "evil@qb.com", "password", "Passw0rdX", "role", "ADMIN")))
                .andExpect(status().isForbidden());
    }

    @Test
    @Order(5)
    @DisplayName("protected /me works with a token and 401s without")
    void me() throws Exception {
        mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + accessToken))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.email").value("test@qb.com"));
        mvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
        mvc.perform(get("/api/auth/me").header("Authorization", "Bearer garbage"))
                .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("TOKEN_INVALID"));
    }

    @Test
    @Order(6)
    @DisplayName("RBAC: customer cannot list users")
    void rbac() throws Exception {
        mvc.perform(get("/api/auth/users").header("Authorization", "Bearer " + accessToken))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    @Order(7)
    @DisplayName("wrong password is 401, correct password is 200")
    void login() throws Exception {
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(body("email", "test@qb.com", "password", "WrongPass1")))
                .andExpect(status().isUnauthorized());
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(body("email", "test@qb.com", "password", "Passw0rdX")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.tokenType").value("Bearer"));
    }

    @Test
    @Order(8)
    @DisplayName("refresh tokens rotate: the old one is single use")
    void refresh() throws Exception {
        mvc.perform(post("/api/auth/refresh").contentType(MediaType.APPLICATION_JSON).content(body("refreshToken", refreshToken)))
                .andExpect(status().isOk());
        mvc.perform(post("/api/auth/refresh").contentType(MediaType.APPLICATION_JSON).content(body("refreshToken", refreshToken)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @Order(9)
    @DisplayName("OTP login: request -> verify, wrong code rejected, code is single use")
    void otp() throws Exception {
        MvcResult r = mvc.perform(post("/api/auth/otp/request").contentType(MediaType.APPLICATION_JSON)
                        .content(body("email", "test@qb.com")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.devOtp").isNotEmpty()).andReturn();
        String otp = json.readTree(r.getResponse().getContentAsString()).path("data").path("devOtp").asText();
        String wrong = otp.equals("000000") ? "111111" : "000000";

        mvc.perform(post("/api/auth/otp/verify").contentType(MediaType.APPLICATION_JSON).content(body("email", "test@qb.com", "otp", wrong)))
                .andExpect(status().isUnauthorized());
        mvc.perform(post("/api/auth/otp/verify").contentType(MediaType.APPLICATION_JSON).content(body("email", "test@qb.com", "otp", otp)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.accessToken").isNotEmpty());
        mvc.perform(post("/api/auth/otp/verify").contentType(MediaType.APPLICATION_JSON).content(body("email", "test@qb.com", "otp", otp)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @Order(10)
    @DisplayName("OTP for an unknown e-mail does not reveal that the account is missing")
    void otpUnknown() throws Exception {
        mvc.perform(post("/api/auth/otp/request").contentType(MediaType.APPLICATION_JSON).content(body("email", "ghost@qb.com")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.devOtp").doesNotExist());
    }

    @Test
    @Order(11)
    @DisplayName("password reset via OTP then login with new password")
    void reset() throws Exception {
        MvcResult r = mvc.perform(post("/api/auth/otp/request").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"test@qb.com\",\"purpose\":\"RESET\"}")).andExpect(status().isOk()).andReturn();
        String otp = json.readTree(r.getResponse().getContentAsString()).path("data").path("devOtp").asText();
        mvc.perform(post("/api/auth/password/reset").contentType(MediaType.APPLICATION_JSON)
                        .content(body("email", "test@qb.com", "otp", otp, "newPassword", "NewPass123")))
                .andExpect(status().isOk());
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(body("email", "test@qb.com", "password", "NewPass123")))
                .andExpect(status().isOk());
    }

    @Test
    @Order(12)
    @DisplayName("account locks after repeated failures")
    void lockout() throws Exception {
        User u = new User();
        u.setName("Lock Me");
        u.setEmail("lock@qb.com");
        u.setPasswordHash(encoder.encode("Correct123"));
        u.setRole(Role.CUSTOMER);
        users.save(u);
        for (int i = 0; i < 5; i++) {
            mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                    .content(body("email", "lock@qb.com", "password", "Bad" + i + "pass")));
        }
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(body("email", "lock@qb.com", "password", "Correct123")))
                .andExpect(status().isTooManyRequests());
    }

    @Test
    @Order(13)
    @DisplayName("health and instance endpoints are public")
    void publicEndpoints() throws Exception {
        mvc.perform(get("/actuator/health")).andExpect(status().isOk());
        mvc.perform(get("/api/auth/_instance")).andExpect(status().isOk()).andExpect(jsonPath("$.data.service").value("auth-service"));
        mvc.perform(get("/nope")).andExpect(status().isUnauthorized());
    }
}
