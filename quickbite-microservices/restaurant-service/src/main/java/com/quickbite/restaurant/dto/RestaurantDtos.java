package com.quickbite.restaurant.dto;

import com.quickbite.restaurant.domain.MenuItem;
import com.quickbite.restaurant.domain.Restaurant;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.util.List;

public final class RestaurantDtos {

    private RestaurantDtos() {
    }

    public record RestaurantRequest(
            @NotBlank @Size(max = 120) String name,
            @Size(max = 600) String description,
            @NotBlank @Size(max = 60) String cuisine,
            @NotBlank @Size(max = 60) String city,
            @NotBlank @Size(max = 240) String address,
            @Size(max = 500) String imageUrl,
            @NotNull @PositiveOrZero @DecimalMax("500.00") BigDecimal deliveryFee,
            @NotNull @Min(5) @Max(180) Integer avgDeliveryMinutes,
            Boolean open,
            Long ownerId) {
    }

    public record MenuItemRequest(
            @NotBlank @Size(max = 120) String name,
            @Size(max = 400) String description,
            @NotNull @DecimalMin(value = "0.01") @DecimalMax("100000.00") BigDecimal price,
            @NotBlank @Size(max = 60) String category,
            boolean veg,
            Boolean available,
            @Size(max = 500) String imageUrl) {
    }

    public record AvailabilityRequest(@NotNull Boolean available) {
    }

    public record OpenRequest(@NotNull Boolean open) {
    }

    public record QuoteRequest(@NotNull Long restaurantId, @NotEmpty @Size(max = 50) List<@NotNull Long> itemIds) {
    }

    public record RestaurantDto(Long id, String name, String description, String cuisine, String city, String address,
                                String imageUrl, Long ownerId, boolean open, double rating, BigDecimal deliveryFee,
                                int avgDeliveryMinutes) {
        public static RestaurantDto from(Restaurant r) {
            return new RestaurantDto(r.getId(), r.getName(), r.getDescription(), r.getCuisine(), r.getCity(),
                    r.getAddress(), r.getImageUrl(), r.getOwnerId(), r.isOpen(), r.getRating(), r.getDeliveryFee(),
                    r.getAvgDeliveryMinutes());
        }
    }

    public record MenuItemDto(Long id, Long restaurantId, String name, String description, BigDecimal price,
                              String category, boolean veg, boolean available, String imageUrl) {
        public static MenuItemDto from(MenuItem m) {
            return new MenuItemDto(m.getId(), m.getRestaurant().getId(), m.getName(), m.getDescription(), m.getPrice(),
                    m.getCategory(), m.isVeg(), m.isAvailable(), m.getImageUrl());
        }
    }

    /** Contract used by order-service to price an order from trusted server side data. */
    public record QuoteResponse(Long restaurantId, String restaurantName, Long ownerId, boolean open,
                                BigDecimal deliveryFee, int avgDeliveryMinutes, List<MenuItemDto> items) {
    }
}
