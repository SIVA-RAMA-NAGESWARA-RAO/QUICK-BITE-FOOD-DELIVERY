package com.quickbite.order.repository;

import com.quickbite.order.domain.Order;
import com.quickbite.order.domain.OrderStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface OrderRepository extends JpaRepository<Order, Long> {

    Optional<Order> findByIdempotencyKey(String key);

    Page<Order> findByCustomerId(Long customerId, Pageable pageable);

    Page<Order> findByRestaurantOwnerIdAndStatusIn(Long ownerId, Collection<OrderStatus> statuses, Pageable pageable);

    Page<Order> findByRestaurantOwnerId(Long ownerId, Pageable pageable);

    Page<Order> findByStatus(OrderStatus status, Pageable pageable);

    // ---- analytics: [status, count, revenue] and [dish, quantity] -------------------------------------------------

    @Query("select o.status, count(o), coalesce(sum(o.total), 0) from CustomerOrder o where o.restaurantOwnerId = :owner group by o.status")
    List<Object[]> statsForOwner(@Param("owner") Long owner);

    @Query("select o.status, count(o), coalesce(sum(o.total), 0) from CustomerOrder o group by o.status")
    List<Object[]> statsForAll();

    @Query("select i.name, sum(i.quantity) from OrderItem i where i.order.restaurantOwnerId = :owner and i.order.status in :statuses group by i.name order by sum(i.quantity) desc")
    List<Object[]> topItemsForOwner(@Param("owner") Long owner, @Param("statuses") Collection<OrderStatus> statuses, Pageable pageable);

    @Query("select i.name, sum(i.quantity) from OrderItem i where i.order.status in :statuses group by i.name order by sum(i.quantity) desc")
    List<Object[]> topItemsForAll(@Param("statuses") Collection<OrderStatus> statuses, Pageable pageable);
}
