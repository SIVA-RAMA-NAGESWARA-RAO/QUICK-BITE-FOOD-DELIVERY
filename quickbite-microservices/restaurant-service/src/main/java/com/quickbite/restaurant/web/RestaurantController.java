package com.quickbite.restaurant.web;

import com.quickbite.common.dto.ApiResponse;
import com.quickbite.common.dto.PageResponse;
import com.quickbite.common.web.CurrentUser;
import com.quickbite.restaurant.dto.RestaurantDtos.*;
import com.quickbite.restaurant.service.RestaurantService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * Public:   GET  /api/restaurants, /{id}, /{id}/menu, /cuisines, /cities
 * Owner/Admin: restaurant + menu management (ownership enforced in the service layer)
 * Internal: POST /internal/order-quote (used by order-service through Eureka)
 */
@RestController
@RequestMapping("/api/restaurants")
public class RestaurantController {

    private static final String MANAGER = "hasAnyRole('RESTAURANT_OWNER','ADMIN')";

    private final RestaurantService service;

    public RestaurantController(RestaurantService service) {
        this.service = service;
    }

    @GetMapping
    public ApiResponse<PageResponse<RestaurantDto>> search(@RequestParam(required = false) String q,
                                                           @RequestParam(required = false) String city,
                                                           @RequestParam(required = false) String cuisine,
                                                           @RequestParam(defaultValue = "false") boolean openOnly,
                                                           @RequestParam(defaultValue = "rating") String sort,
                                                           @RequestParam(defaultValue = "0") int page,
                                                           @RequestParam(defaultValue = "12") int size) {
        return ApiResponse.ok(service.search(q, city, cuisine, openOnly, sort, page, size));
    }

    @GetMapping("/cuisines")
    public ApiResponse<List<String>> cuisines() {
        return ApiResponse.ok(service.cuisines());
    }

    @GetMapping("/cities")
    public ApiResponse<List<String>> cities() {
        return ApiResponse.ok(service.cities());
    }

    @GetMapping("/{id}")
    public ApiResponse<RestaurantDto> get(@PathVariable Long id) {
        return ApiResponse.ok(service.get(id));
    }

    @GetMapping("/{id}/menu")
    public ApiResponse<List<MenuItemDto>> menu(@PathVariable Long id) {
        return ApiResponse.ok(service.menu(id));
    }

    // ---- management ---------------------------------------------------------------------------------------------

    @GetMapping("/manage/mine")
    @PreAuthorize(MANAGER)
    public ApiResponse<List<RestaurantDto>> mine() {
        return ApiResponse.ok(service.mine(CurrentUser.require()));
    }

    @PostMapping
    @PreAuthorize(MANAGER)
    public ResponseEntity<ApiResponse<RestaurantDto>> create(@Valid @RequestBody RestaurantRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok("Restaurant created", service.create(req, CurrentUser.require())));
    }

    @PutMapping("/{id}")
    @PreAuthorize(MANAGER)
    public ApiResponse<RestaurantDto> update(@PathVariable Long id, @Valid @RequestBody RestaurantRequest req) {
        return ApiResponse.ok("Restaurant updated", service.update(id, req, CurrentUser.require()));
    }

    @PatchMapping("/{id}/open")
    @PreAuthorize(MANAGER)
    public ApiResponse<RestaurantDto> open(@PathVariable Long id, @Valid @RequestBody OpenRequest req) {
        return ApiResponse.ok(req.open() ? "Restaurant is now open" : "Restaurant is now closed",
                service.setOpen(id, req.open(), CurrentUser.require()));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize(MANAGER)
    public ApiResponse<Void> delete(@PathVariable Long id) {
        service.delete(id, CurrentUser.require());
        return ApiResponse.ok("Restaurant deleted", null);
    }

    @PostMapping("/{id}/menu")
    @PreAuthorize(MANAGER)
    public ResponseEntity<ApiResponse<MenuItemDto>> addItem(@PathVariable Long id, @Valid @RequestBody MenuItemRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok("Menu item added", service.addItem(id, req, CurrentUser.require())));
    }

    @PutMapping("/menu-items/{itemId}")
    @PreAuthorize(MANAGER)
    public ApiResponse<MenuItemDto> updateItem(@PathVariable Long itemId, @Valid @RequestBody MenuItemRequest req) {
        return ApiResponse.ok("Menu item updated", service.updateItem(itemId, req, CurrentUser.require()));
    }

    @PatchMapping("/menu-items/{itemId}/availability")
    @PreAuthorize(MANAGER)
    public ApiResponse<MenuItemDto> availability(@PathVariable Long itemId, @Valid @RequestBody AvailabilityRequest req) {
        return ApiResponse.ok(req.available() ? "Item is available" : "Item marked sold out",
                service.setAvailability(itemId, req.available(), CurrentUser.require()));
    }

    @DeleteMapping("/menu-items/{itemId}")
    @PreAuthorize(MANAGER)
    public ApiResponse<Void> deleteItem(@PathVariable Long itemId) {
        service.deleteItem(itemId, CurrentUser.require());
        return ApiResponse.ok("Menu item deleted", null);
    }

    // ---- service to service -------------------------------------------------------------------------------------

    @PostMapping("/internal/order-quote")
    public ApiResponse<QuoteResponse> quote(@Valid @RequestBody QuoteRequest req) {
        return ApiResponse.ok(service.quote(req));
    }
}
