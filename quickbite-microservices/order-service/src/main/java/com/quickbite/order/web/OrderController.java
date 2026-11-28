package com.quickbite.order.web;

import com.quickbite.common.dto.ApiResponse;
import com.quickbite.common.dto.PageResponse;
import com.quickbite.common.web.CurrentUser;
import com.quickbite.order.domain.OrderStatus;
import com.quickbite.order.domain.PromoCode;
import com.quickbite.order.dto.OrderDtos.*;
import com.quickbite.order.service.OrderService;
import com.quickbite.order.service.PromoService;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/orders")
public class OrderController {

    private static final String CUSTOMER = "hasRole('CUSTOMER')";
    private static final String MANAGER = "hasAnyRole('RESTAURANT_OWNER','ADMIN')";

    private final OrderService service;
    private final PromoService promos;

    public OrderController(OrderService service, PromoService promos) {
        this.service = service;
        this.promos = promos;
    }

    // ---- customer -------------------------------------------------------------------------------------------------

    @PostMapping
    @PreAuthorize(CUSTOMER)
    public ResponseEntity<ApiResponse<OrderDto>> place(@Valid @RequestBody PlaceOrderRequest req,
                                                       @RequestHeader(HttpHeaders.AUTHORIZATION) String auth) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok("Order placed", service.placeOrder(req, CurrentUser.require(), auth)));
    }

    @GetMapping("/my")
    public ApiResponse<PageResponse<OrderDto>> mine(@RequestParam(defaultValue = "0") int page,
                                                    @RequestParam(defaultValue = "10") int size) {
        return ApiResponse.ok(service.mine(CurrentUser.require(), page, size));
    }

    @PostMapping("/{id}/cancel")
    @PreAuthorize("hasAnyRole('CUSTOMER','ADMIN')")
    public ApiResponse<OrderDto> cancel(@PathVariable Long id, @RequestBody(required = false) @Valid ReasonRequest body,
                                        @RequestHeader(HttpHeaders.AUTHORIZATION) String auth) {
        return ApiResponse.ok("Order cancelled", service.cancelByCustomer(id, body == null ? null : body.note(), CurrentUser.require(), auth));
    }

    @PostMapping("/promo/validate")
    @PreAuthorize(CUSTOMER)
    public ApiResponse<PromoResult> validatePromo(@Valid @RequestBody PromoValidateRequest req) {
        return ApiResponse.ok("Promo applied", promos.evaluate(req.code(), req.subtotal()));
    }

    @GetMapping("/promo")
    public ApiResponse<List<PromoCode>> offers() {
        return ApiResponse.ok(promos.active());
    }

    // ---- restaurant / admin ---------------------------------------------------------------------------------------

    @GetMapping("/incoming")
    @PreAuthorize(MANAGER)
    public ApiResponse<PageResponse<OrderDto>> incoming(@RequestParam(required = false) List<OrderStatus> status,
                                                        @RequestParam(defaultValue = "0") int page,
                                                        @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.ok(service.incoming(CurrentUser.require(), status, page, size));
    }

    @PostMapping("/{id}/accept")
    @PreAuthorize(MANAGER)
    public ApiResponse<OrderDto> accept(@PathVariable Long id, @RequestHeader(HttpHeaders.AUTHORIZATION) String auth) {
        return ApiResponse.ok("Order accepted", service.accept(id, CurrentUser.require(), auth));
    }

    @PostMapping("/{id}/reject")
    @PreAuthorize(MANAGER)
    public ApiResponse<OrderDto> reject(@PathVariable Long id, @RequestBody(required = false) @Valid ReasonRequest body,
                                        @RequestHeader(HttpHeaders.AUTHORIZATION) String auth) {
        return ApiResponse.ok("Order rejected and payment refunded", service.reject(id, body == null ? null : body.note(), CurrentUser.require(), auth));
    }

    @PatchMapping("/{id}/status")
    @PreAuthorize(MANAGER)
    public ApiResponse<OrderDto> status(@PathVariable Long id, @Valid @RequestBody StatusRequest req,
                                        @RequestHeader(HttpHeaders.AUTHORIZATION) String auth) {
        return ApiResponse.ok("Status updated", service.updateStatus(id, req.status(), req.note(), CurrentUser.require(), auth));
    }

    @GetMapping("/analytics")
    @PreAuthorize(MANAGER)
    public ApiResponse<Analytics> analytics() {
        return ApiResponse.ok(service.analytics(CurrentUser.require()));
    }

    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<PageResponse<OrderDto>> all(@RequestParam(required = false) OrderStatus status,
                                                   @RequestParam(defaultValue = "0") int page,
                                                   @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.ok(service.all(status, page, size));
    }

    // ---- shared ---------------------------------------------------------------------------------------------------

    @GetMapping("/{id}")
    public ApiResponse<OrderDto> get(@PathVariable Long id) {
        return ApiResponse.ok(service.get(id, CurrentUser.require()));
    }
}
