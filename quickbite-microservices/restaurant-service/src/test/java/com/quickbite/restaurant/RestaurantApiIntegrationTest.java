package com.quickbite.restaurant;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.quickbite.common.model.Role;
import com.quickbite.common.security.AuthenticatedUser;
import com.quickbite.common.security.JwtTokenProvider;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Duration;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class RestaurantApiIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JwtTokenProvider jwt;

    private String bearer(long id, Role role) {
        return "Bearer " + jwt.generateAccessToken(new AuthenticatedUser(id, "u" + id + "@qb.com", "User " + id, role));
    }

    private static final String RESTAURANT = """
            {"name":"Test Kitchen","description":"d","cuisine":"Thai","city":"Pune","address":"1 Main Road",
             "deliveryFee":20,"avgDeliveryMinutes":30}""";
    private static final String ITEM = """
            {"name":"Pad Thai","description":"noodles","price":180.50,"category":"Mains","veg":true}""";

    private static long restaurantId;
    private static long itemId;

    @Test
    @Order(1)
    @DisplayName("owner creates a restaurant (201) and becomes its owner")
    void create() throws Exception {
        String res = mvc.perform(post("/api/restaurants").header("Authorization", bearer(10, Role.RESTAURANT_OWNER))
                        .contentType(MediaType.APPLICATION_JSON).content(RESTAURANT))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.data.ownerId").value(10)).andReturn().getResponse().getContentAsString();
        restaurantId = json.readTree(res).path("data").path("id").asLong();
        assertThat(restaurantId).isPositive();
    }

    @Test
    @Order(2)
    @DisplayName("customers cannot create restaurants; anonymous gets 401")
    void createDenied() throws Exception {
        mvc.perform(post("/api/restaurants").header("Authorization", bearer(11, Role.CUSTOMER))
                .contentType(MediaType.APPLICATION_JSON).content(RESTAURANT)).andExpect(status().isForbidden());
        mvc.perform(post("/api/restaurants").contentType(MediaType.APPLICATION_JSON).content(RESTAURANT))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @Order(3)
    @DisplayName("validation: negative price is a 400")
    void validation() throws Exception {
        mvc.perform(post("/api/restaurants/" + restaurantId + "/menu").header("Authorization", bearer(10, Role.RESTAURANT_OWNER))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Bad\",\"price\":-5,\"category\":\"x\",\"veg\":true}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    @Test
    @Order(4)
    @DisplayName("owner adds a menu item")
    void addItem() throws Exception {
        String res = mvc.perform(post("/api/restaurants/" + restaurantId + "/menu").header("Authorization", bearer(10, Role.RESTAURANT_OWNER))
                        .contentType(MediaType.APPLICATION_JSON).content(ITEM))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.data.price").value(180.50)).andReturn().getResponse().getContentAsString();
        itemId = json.readTree(res).path("data").path("id").asLong();
    }

    @Test
    @Order(5)
    @DisplayName("another owner cannot modify it (403) but the admin can")
    void ownership() throws Exception {
        mvc.perform(patch("/api/restaurants/menu-items/" + itemId + "/availability").header("Authorization", bearer(99, Role.RESTAURANT_OWNER))
                .contentType(MediaType.APPLICATION_JSON).content("{\"available\":false}")).andExpect(status().isForbidden());
        mvc.perform(patch("/api/restaurants/menu-items/" + itemId + "/availability").header("Authorization", bearer(1, Role.ADMIN))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"available\":false}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.available").value(false));
    }

    @Test
    @Order(6)
    @DisplayName("browsing is public and the menu reflects the availability change (cache evicted)")
    void browse() throws Exception {
        mvc.perform(get("/api/restaurants")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[?(@.name=='Test Kitchen')]").isNotEmpty());
        mvc.perform(get("/api/restaurants/" + restaurantId + "/menu"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data[0].available").value(false));
    }

    @Test
    @Order(7)
    @DisplayName("search matches dish names")
    void searchByDish() throws Exception {
        mvc.perform(get("/api/restaurants?q=pad thai")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalItems").value(1));
        mvc.perform(get("/api/restaurants?q=zzzz")).andExpect(jsonPath("$.data.totalItems").value(0));
    }

    @Test
    @Order(8)
    @DisplayName("order-quote returns trusted prices and rejects foreign items")
    void quote() throws Exception {
        mvc.perform(post("/api/restaurants/internal/order-quote").header("Authorization", bearer(11, Role.CUSTOMER))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"restaurantId\":" + restaurantId + ",\"itemIds\":[" + itemId + "]}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.items[0].price").value(180.50))
                .andExpect(jsonPath("$.data.ownerId").value(10));
        mvc.perform(post("/api/restaurants/internal/order-quote").header("Authorization", bearer(11, Role.CUSTOMER))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"restaurantId\":" + restaurantId + ",\"itemIds\":[987654]}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    @Order(9)
    @DisplayName("unknown restaurant is 404 with the standard error envelope")
    void notFound() throws Exception {
        mvc.perform(get("/api/restaurants/424242")).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false)).andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    @Order(10)
    @DisplayName("expired token is rejected with TOKEN_EXPIRED")
    void expired() throws Exception {
        String old = "Bearer " + jwt.generateAccessToken(new AuthenticatedUser(10L, "x@qb.com", "X", Role.RESTAURANT_OWNER),
                Instant.now().minus(Duration.ofDays(1)));
        mvc.perform(get("/api/restaurants/manage/mine").header("Authorization", old))
                .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("TOKEN_EXPIRED"));
    }

    @Test
    @Order(11)
    @DisplayName("owner deletes menu item and restaurant")
    void deleteEverything() throws Exception {
        mvc.perform(delete("/api/restaurants/menu-items/" + itemId).header("Authorization", bearer(10, Role.RESTAURANT_OWNER)))
                .andExpect(status().isOk());
        mvc.perform(delete("/api/restaurants/" + restaurantId).header("Authorization", bearer(10, Role.RESTAURANT_OWNER)))
                .andExpect(status().isOk());
        mvc.perform(get("/api/restaurants/" + restaurantId)).andExpect(status().isNotFound());
    }
}
