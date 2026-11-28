package com.quickbite.restaurant.repository;

import com.quickbite.restaurant.domain.Restaurant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;

import java.util.List;

public interface RestaurantRepository extends JpaRepository<Restaurant, Long>, JpaSpecificationExecutor<Restaurant> {

    List<Restaurant> findByOwnerIdOrderByNameAsc(Long ownerId);

    @Query("select distinct r.cuisine from Restaurant r order by r.cuisine")
    List<String> findCuisines();

    @Query("select distinct r.city from Restaurant r order by r.city")
    List<String> findCities();
}
