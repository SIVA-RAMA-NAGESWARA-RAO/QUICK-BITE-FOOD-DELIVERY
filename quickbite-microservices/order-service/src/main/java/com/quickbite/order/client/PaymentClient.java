package com.quickbite.order.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.quickbite.common.exception.ApiException;
import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import io.github.resilience4j.retry.annotation.Retry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.client.loadbalancer.LoadBalanced;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatusCode;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * order-service -> payment-service (the Order -> Payment inter-service call of the problem statement).
 * Charging is retried safely because payment-service is idempotent on the idempotency key.
 */
@Component
public class PaymentClient {

    private static final Logger log = LoggerFactory.getLogger(PaymentClient.class);

    private final RestClient http;
    private final ObjectMapper mapper;
    private final String internalKey;

    public PaymentClient(@LoadBalanced RestClient.Builder builder, ObjectMapper mapper,
                         @Value("${quickbite.internal-key}") String internalKey) {
        this.mapper = mapper;
        this.internalKey = internalKey;
        this.http = builder.baseUrl("http://payment-service")
                .defaultStatusHandler(HttpStatusCode::is4xxClientError, (req, res) -> {
                    throw ClientSupport.toApiException(mapper, res);
                }).build();
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Payment(Long id, Long orderId, BigDecimal amount, String method, String status, String transactionRef) {
    }

    public record ChargeCommand(Long orderId, BigDecimal amount, String method, String upiId, String cardNumber, String idempotencyKey) {
    }

    @Retry(name = "payment-service", fallbackMethod = "chargeFallback")
    @CircuitBreaker(name = "payment-service")
    public Payment charge(String token, ChargeCommand cmd) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("orderId", cmd.orderId());
        body.put("amount", cmd.amount());
        body.put("method", cmd.method());
        body.put("upiId", cmd.upiId());
        body.put("cardNumber", cmd.cardNumber());
        body.put("idempotencyKey", cmd.idempotencyKey());
        return read(http.post().uri("/api/payments")
                .header(HttpHeaders.AUTHORIZATION, ClientSupport.bearer(token))
                .body(body).retrieve().body(JsonNode.class));
    }

    @Retry(name = "payment-service", fallbackMethod = "refundFallback")
    @CircuitBreaker(name = "payment-service")
    public Payment refund(String token, Long orderId) {
        return read(http.post().uri("/api/payments/order/{id}/refund", orderId)
                .header(HttpHeaders.AUTHORIZATION, ClientSupport.bearer(token))
                .header("X-Internal-Key", internalKey)
                .retrieve().body(JsonNode.class));
    }

    private Payment read(JsonNode body) {
        try {
            return mapper.treeToValue(body.get("data"), Payment.class);
        } catch (Exception e) {
            throw new IllegalStateException("Unreadable response from payment-service", e);
        }
    }

    @SuppressWarnings("unused")
    private Payment chargeFallback(String token, ChargeCommand cmd, Exception e) {
        if (e instanceof ApiException api) throw api;
        log.error("payment-service unavailable while charging order {}: {}", cmd.orderId(), e.toString());
        throw ApiException.unavailable("Payment service is temporarily unavailable. You were not charged - please try again shortly.");
    }

    @SuppressWarnings("unused")
    private Payment refundFallback(String token, Long orderId, Exception e) {
        if (e instanceof ApiException api) throw api;
        log.error("payment-service unavailable while refunding order {}: {}", orderId, e.toString());
        throw ApiException.unavailable("Payment service is temporarily unavailable, refund could not be issued. Please retry.");
    }
}
