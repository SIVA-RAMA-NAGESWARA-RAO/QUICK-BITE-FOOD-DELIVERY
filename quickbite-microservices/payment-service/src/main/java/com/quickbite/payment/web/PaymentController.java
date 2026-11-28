package com.quickbite.payment.web;

import com.quickbite.common.dto.ApiResponse;
import com.quickbite.common.dto.PageResponse;
import com.quickbite.common.exception.ApiException;
import com.quickbite.common.web.CurrentUser;
import com.quickbite.payment.domain.Payment;
import com.quickbite.payment.dto.PaymentDtos.*;
import com.quickbite.payment.service.PaymentService;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

@RestController
@RequestMapping("/api/payments")
public class PaymentController {

    private final PaymentService service;
    private final String internalKey;

    public PaymentController(PaymentService service, @Value("${quickbite.internal-key}") String internalKey) {
        this.service = service;
        this.internalKey = internalKey;
    }

    @PostMapping
    @PreAuthorize("hasAnyRole('CUSTOMER','ADMIN')")
    public ResponseEntity<ApiResponse<PaymentDto>> charge(@Valid @RequestBody PaymentRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok("Payment processed", service.charge(req, CurrentUser.require())));
    }

    @GetMapping("/order/{orderId}")
    public ApiResponse<PaymentDto> forOrder(@PathVariable Long orderId) {
        return ApiResponse.ok(service.forOrder(orderId, CurrentUser.require()));
    }

    @GetMapping("/my")
    public ApiResponse<PageResponse<PaymentDto>> mine(@RequestParam(defaultValue = "0") int page,
                                                      @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.ok(service.mine(CurrentUser.require().userId(), page, size));
    }

    /** Service-to-service (X-Internal-Key from order-service) or ADMIN. The gateway strips X-Internal-Key from outside traffic. */
    @PostMapping("/order/{orderId}/refund")
    public ApiResponse<PaymentDto> refund(@PathVariable Long orderId,
                                          @RequestHeader(value = "X-Internal-Key", required = false) String key) {
        boolean trusted = key != null && MessageDigest.isEqual(key.getBytes(StandardCharsets.UTF_8), internalKey.getBytes(StandardCharsets.UTF_8));
        if (!trusted && !CurrentUser.require().isAdmin()) {
            throw ApiException.forbidden("Refunds can only be issued by the order service or an administrator");
        }
        return ApiResponse.ok("Payment refunded", service.refundByOrder(orderId));
    }

    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<PageResponse<PaymentDto>> all(@RequestParam(required = false) Payment.Status status,
                                                     @RequestParam(defaultValue = "0") int page,
                                                     @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.ok(service.all(status, page, size));
    }

    @GetMapping("/summary")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<Summary> summary() {
        return ApiResponse.ok(service.summary());
    }
}
