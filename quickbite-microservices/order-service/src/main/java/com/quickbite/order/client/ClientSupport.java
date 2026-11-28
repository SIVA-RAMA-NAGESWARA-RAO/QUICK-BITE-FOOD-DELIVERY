package com.quickbite.order.client;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.quickbite.common.exception.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.ClientHttpResponse;

import java.io.IOException;

/** Shared helpers for the service-to-service clients. */
final class ClientSupport {

    private ClientSupport() {
    }

    /** Re-throws a downstream 4xx as the same ApiException (status + message) so the caller sees the real reason. */
    static ApiException toApiException(ObjectMapper mapper, ClientHttpResponse res) throws IOException {
        HttpStatus status = HttpStatus.resolve(res.getStatusCode().value());
        String message = "Downstream request failed";
        String code = "DOWNSTREAM_ERROR";
        try {
            JsonNode body = mapper.readTree(res.getBody().readAllBytes());
            if (body.hasNonNull("message")) message = body.get("message").asText();
            if (body.hasNonNull("code")) code = body.get("code").asText();
        } catch (Exception ignored) {
            // non JSON body: keep defaults
        }
        return new ApiException(status == null ? HttpStatus.BAD_REQUEST : status, code, message);
    }

    static String bearer(String token) {
        return token.regionMatches(true, 0, "Bearer ", 0, 7) ? token : "Bearer " + token;
    }
}
