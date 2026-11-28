package com.quickbite.order.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.quickbite.common.exception.ApiException;
import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import io.github.resilience4j.retry.annotation.Retry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatusCode;
import org.springframework.stereotype.Component;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

/**
 * order-service -> restaurant-service. The base URL uses the Eureka service id (http://restaurant-service);
 * the @LoadBalanced builder resolves it to a live instance with client side round-robin.
 * Wrapped in Retry + CircuitBreaker; when the service is unreachable the caller gets a clean 503.
 */
@Component
public class RestaurantClient {

    private static final Logger log = LoggerFactory.getLogger(RestaurantClient.class);

    private final RestClient http;
    private final ObjectMapper mapper;

    public RestaurantClient(RestClient.Builder builder, ObjectMapper mapper,
                            @Value("${quickbite.clients.restaurant-url}") String baseUrl) {
        this.mapper = mapper;
        this.http = builder.baseUrl(baseUrl)
                .defaultStatusHandler(HttpStatusCode::is4xxClientError, (req, res) -> {
                    throw ClientSupport.toApiException(mapper, res);
                }).build();
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record MenuItem(Long id, Long restaurantId, String name, BigDecimal price, boolean available) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Quote(Long restaurantId, String restaurantName, Long ownerId, boolean open, BigDecimal deliveryFee,
                        int avgDeliveryMinutes, List<MenuItem> items) {
    }

    @Retry(name = "restaurant-service", fallbackMethod = "quoteFallback")
    @CircuitBreaker(name = "restaurant-service")
    public Quote quote(String token, Long restaurantId, List<Long> itemIds) {
        JsonNode body = http.post().uri("/api/restaurants/internal/order-quote")
                .header(HttpHeaders.AUTHORIZATION, ClientSupport.bearer(token))
                .body(Map.of("restaurantId", restaurantId, "itemIds", itemIds))
                .retrieve().body(JsonNode.class);
        try {
            return mapper.treeToValue(body.get("data"), Quote.class);
        } catch (Exception e) {
            throw new IllegalStateException("Unreadable response from restaurant-service", e);
        }
    }

    @SuppressWarnings("unused")
    private Quote quoteFallback(String token, Long restaurantId, List<Long> itemIds, Exception e) {
        if (e instanceof ApiException api) throw api;
        log.error("restaurant-service unavailable: {}", e.toString());
        throw ApiException.unavailable("Restaurant service is temporarily unavailable. Please try again in a moment.");
    }
}
