package com.quickbite.restaurant.service;

import com.quickbite.common.dto.PageResponse;
import com.quickbite.common.exception.ApiException;
import com.quickbite.common.security.AuthenticatedUser;
import com.quickbite.restaurant.domain.MenuItem;
import com.quickbite.restaurant.domain.Restaurant;
import com.quickbite.restaurant.dto.RestaurantDtos.*;
import com.quickbite.restaurant.repository.MenuItemRepository;
import com.quickbite.restaurant.repository.RestaurantRepository;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@Transactional
public class RestaurantService {

    private final RestaurantRepository restaurants;
    private final MenuItemRepository menu;

    public RestaurantService(RestaurantRepository restaurants, MenuItemRepository menu) {
        this.restaurants = restaurants;
        this.menu = menu;
    }

    // ---- browse (public) ----------------------------------------------------------------------------------------

    @Transactional(readOnly = true)
    public PageResponse<RestaurantDto> search(String q, String city, String cuisine, boolean openOnly,
                                              String sort, int page, int size) {
        Sort s = switch (sort == null ? "rating" : sort) {
            case "fee" -> Sort.by("deliveryFee").ascending().and(Sort.by("name"));
            case "time" -> Sort.by("avgDeliveryMinutes").ascending().and(Sort.by("name"));
            case "name" -> Sort.by("name").ascending();
            default -> Sort.by("rating").descending().and(Sort.by("name"));
        };
        var pageable = PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 50), s);
        return PageResponse.of(restaurants.findAll(filter(q, city, cuisine, openOnly), pageable), RestaurantDto::from);
    }

    @Transactional(readOnly = true)
    public RestaurantDto get(Long id) {
        return RestaurantDto.from(find(id));
    }

    @Transactional(readOnly = true)
    public List<String> cuisines() {
        return restaurants.findCuisines();
    }

    @Transactional(readOnly = true)
    public List<String> cities() {
        return restaurants.findCities();
    }

    @Cacheable(value = "menus", key = "#restaurantId")
    @Transactional(readOnly = true)
    public List<MenuItemDto> menu(Long restaurantId) {
        find(restaurantId);
        return menu.findByRestaurantIdOrderByCategoryAscNameAsc(restaurantId).stream().map(MenuItemDto::from).toList();
    }

    // ---- restaurant management (owner / admin) --------------------------------------------------------------------

    @Transactional(readOnly = true)
    public List<RestaurantDto> mine(AuthenticatedUser user) {
        List<Restaurant> list = user.isAdmin() ? restaurants.findAll(Sort.by("name")) : restaurants.findByOwnerIdOrderByNameAsc(user.userId());
        return list.stream().map(RestaurantDto::from).toList();
    }

    public RestaurantDto create(RestaurantRequest req, AuthenticatedUser user) {
        Restaurant r = new Restaurant();
        apply(r, req);
        r.setOwnerId(user.isAdmin() && req.ownerId() != null ? req.ownerId() : user.userId());
        return RestaurantDto.from(restaurants.save(r));
    }

    public RestaurantDto update(Long id, RestaurantRequest req, AuthenticatedUser user) {
        Restaurant r = find(id);
        assertCanManage(r, user);
        apply(r, req);
        if (user.isAdmin() && req.ownerId() != null) r.setOwnerId(req.ownerId());
        return RestaurantDto.from(r);
    }

    public RestaurantDto setOpen(Long id, boolean open, AuthenticatedUser user) {
        Restaurant r = find(id);
        assertCanManage(r, user);
        r.setOpen(open);
        return RestaurantDto.from(r);
    }

    @CacheEvict(value = "menus", allEntries = true)
    public void delete(Long id, AuthenticatedUser user) {
        Restaurant r = find(id);
        assertCanManage(r, user);
        restaurants.delete(r);
    }

    // ---- menu management ----------------------------------------------------------------------------------------

    @CacheEvict(value = "menus", allEntries = true)
    public MenuItemDto addItem(Long restaurantId, MenuItemRequest req, AuthenticatedUser user) {
        Restaurant r = find(restaurantId);
        assertCanManage(r, user);
        MenuItem m = new MenuItem();
        m.setRestaurant(r);
        apply(m, req);
        return MenuItemDto.from(menu.save(m));
    }

    @CacheEvict(value = "menus", allEntries = true)
    public MenuItemDto updateItem(Long itemId, MenuItemRequest req, AuthenticatedUser user) {
        MenuItem m = findItem(itemId);
        assertCanManage(m.getRestaurant(), user);
        apply(m, req);
        return MenuItemDto.from(m);
    }

    @CacheEvict(value = "menus", allEntries = true)
    public MenuItemDto setAvailability(Long itemId, boolean available, AuthenticatedUser user) {
        MenuItem m = findItem(itemId);
        assertCanManage(m.getRestaurant(), user);
        m.setAvailable(available);
        return MenuItemDto.from(m);
    }

    @CacheEvict(value = "menus", allEntries = true)
    public void deleteItem(Long itemId, AuthenticatedUser user) {
        MenuItem m = findItem(itemId);
        assertCanManage(m.getRestaurant(), user);
        menu.delete(m);
    }

    // ---- service to service ---------------------------------------------------------------------------------------

    @Transactional(readOnly = true)
    public QuoteResponse quote(QuoteRequest req) {
        Restaurant r = find(req.restaurantId());
        Set<Long> ids = req.itemIds().stream().collect(Collectors.toSet());
        List<MenuItem> items = menu.findByRestaurantIdAndIdIn(r.getId(), ids);
        if (items.size() != ids.size()) {
            Set<Long> found = items.stream().map(MenuItem::getId).collect(Collectors.toSet());
            ids.removeAll(found);
            throw ApiException.badRequest("Menu item(s) " + ids + " do not belong to restaurant " + r.getId());
        }
        return new QuoteResponse(r.getId(), r.getName(), r.getOwnerId(), r.isOpen(), r.getDeliveryFee(),
                r.getAvgDeliveryMinutes(), items.stream().map(MenuItemDto::from).toList());
    }

    // ---- helpers ------------------------------------------------------------------------------------------------

    private Restaurant find(Long id) {
        return restaurants.findById(id).orElseThrow(() -> ApiException.notFound("Restaurant " + id + " not found"));
    }

    private MenuItem findItem(Long id) {
        return menu.findById(id).orElseThrow(() -> ApiException.notFound("Menu item " + id + " not found"));
    }

    static void assertCanManage(Restaurant r, AuthenticatedUser user) {
        if (!user.isAdmin() && !r.getOwnerId().equals(user.userId())) {
            throw ApiException.forbidden("You can only manage your own restaurants");
        }
    }

    private static void apply(Restaurant r, RestaurantRequest q) {
        r.setName(q.name().trim());
        r.setDescription(q.description());
        r.setCuisine(q.cuisine().trim());
        r.setCity(q.city().trim());
        r.setAddress(q.address().trim());
        r.setImageUrl(q.imageUrl());
        r.setDeliveryFee(q.deliveryFee());
        r.setAvgDeliveryMinutes(q.avgDeliveryMinutes());
        if (q.open() != null) r.setOpen(q.open());
    }

    private static void apply(MenuItem m, MenuItemRequest q) {
        m.setName(q.name().trim());
        m.setDescription(q.description());
        m.setPrice(q.price());
        m.setCategory(q.category().trim());
        m.setVeg(q.veg());
        m.setImageUrl(q.imageUrl());
        if (q.available() != null) m.setAvailable(q.available());
    }

    /** Free text matches restaurant name, cuisine OR any dish on the menu ("biryani" finds the biryani house). */
    static Specification<Restaurant> filter(String q, String city, String cuisine, boolean openOnly) {
        return (root, query, cb) -> {
            List<Predicate> p = new ArrayList<>();
            if (q != null && !q.isBlank()) {
                String like = "%" + q.trim().toLowerCase() + "%";
                Subquery<Long> sub = query.subquery(Long.class);
                Root<MenuItem> mi = sub.from(MenuItem.class);
                sub.select(mi.get("id")).where(cb.equal(mi.get("restaurant"), root), cb.like(cb.lower(mi.get("name")), like));
                p.add(cb.or(cb.like(cb.lower(root.get("name")), like), cb.like(cb.lower(root.get("cuisine")), like),
                        cb.exists(sub)));
            }
            if (city != null && !city.isBlank()) p.add(cb.equal(cb.lower(root.get("city")), city.trim().toLowerCase()));
            if (cuisine != null && !cuisine.isBlank()) p.add(cb.equal(cb.lower(root.get("cuisine")), cuisine.trim().toLowerCase()));
            if (openOnly) p.add(cb.isTrue(root.get("open")));
            return cb.and(p.toArray(new Predicate[0]));
        };
    }
}
