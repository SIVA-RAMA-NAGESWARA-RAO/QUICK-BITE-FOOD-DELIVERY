package com.quickbite.restaurant.config;

import com.quickbite.restaurant.domain.MenuItem;
import com.quickbite.restaurant.domain.Restaurant;
import com.quickbite.restaurant.repository.RestaurantRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;

/** Seeds six restaurants for the demo owners created by auth-service (user ids 2 and 4). */
@Component
@ConditionalOnProperty(name = "quickbite.seed.enabled", havingValue = "true")
public class DemoDataSeeder implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(DemoDataSeeder.class);
    private final RestaurantRepository repo;

    public DemoDataSeeder(RestaurantRepository repo) {
        this.repo = repo;
    }

    private static String img(long id) {
        return "https://images.pexels.com/photos/" + id + "/pexels-photo-" + id + ".jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200";
    }

    @Override
    public void run(String... args) {
        if (repo.count() > 0) return;

        Restaurant r1 = restaurant(2L, "Smokehouse Burger Co.", "American", "Bengaluru", "12, Church Street, MG Road",
                "Dry-aged beef, brioche buns baked every morning and fries cut in-house.", 4.5, "29", 25, img(5488052));
        item(r1, "Classic Smoke Burger", "Beef patty, cheddar, caramelised onion, house sauce", "249", "Burgers", false);
        item(r1, "Crispy Chicken Burger", "Buttermilk fried thigh, slaw, pickles", "229", "Burgers", false);
        item(r1, "Paneer Tikka Burger", "Tandoori paneer steak, mint mayo", "199", "Burgers", true);
        item(r1, "Loaded Fries", "Cheese sauce, jalapeno, spring onion", "149", "Sides", true);
        item(r1, "Onion Rings", "Beer-batter, chipotle dip", "119", "Sides", true);
        item(r1, "Salted Caramel Shake", "Thick shake, whipped cream", "169", "Drinks", true);

        Restaurant r2 = restaurant(4L, "Dum Pukht Biryani House", "Biryani", "Chennai", "45, Anna Salai, T. Nagar",
                "Slow cooked dum biryani sealed with dough, the way it was done in Awadh.", 4.7, "35", 35, img(34484975));
        item(r2, "Chicken Dum Biryani", "Long grain basmati, saffron, tender chicken", "289", "Biryani", false);
        item(r2, "Mutton Biryani", "Slow cooked mutton on the bone", "369", "Biryani", false);
        item(r2, "Veg Dum Biryani", "Seasonal vegetables, paneer, fried onions", "219", "Biryani", true);
        item(r2, "Chicken 65", "Spicy, curry leaf, crisp", "199", "Starters", false);
        item(r2, "Mirchi ka Salan", "Peanut-sesame gravy", "89", "Sides", true);
        item(r2, "Double ka Meetha", "Hyderabadi bread pudding", "99", "Desserts", true);

        Restaurant r3 = restaurant(2L, "Fire & Dough", "Italian", "Bengaluru", "7, 12th Main, Indiranagar",
                "Neapolitan pizza in a 450 degree wood oven. 48-hour fermented dough.", 4.4, "39", 30, img(6223172));
        item(r3, "Margherita", "San Marzano tomato, fior di latte, basil", "329", "Pizza", true);
        item(r3, "Diavola", "Spicy salami, chilli oil, mozzarella", "429", "Pizza", false);
        item(r3, "Quattro Formaggi", "Mozzarella, gorgonzola, parmesan, fontina", "449", "Pizza", true);
        item(r3, "Penne Arrabbiata", "Garlic, chilli, tomato", "279", "Pasta", true);
        item(r3, "Garlic Knots", "Six knots with herb butter", "139", "Sides", true);
        item(r3, "Tiramisu", "Mascarpone, espresso, cocoa", "189", "Desserts", true);

        Restaurant r4 = restaurant(4L, "Sakura Sushi Bar", "Japanese", "Bengaluru", "88, Koramangala 5th Block",
                "Hand rolled sushi, ramen and small plates by a chef trained in Osaka.", 4.6, "49", 40, img(11064614));
        item(r4, "Salmon Nigiri (6 pc)", "Norwegian salmon, seasoned rice", "499", "Sushi", false);
        item(r4, "Dragon Roll (8 pc)", "Tempura prawn, avocado, unagi sauce", "559", "Sushi", false);
        item(r4, "Avocado Maki (8 pc)", "Avocado, cucumber, sesame", "379", "Sushi", true);
        item(r4, "Tonkotsu Ramen", "18 hour pork broth, chashu, ajitama", "449", "Ramen", false);
        item(r4, "Edamame", "Sea salt", "159", "Small plates", true);
        item(r4, "Matcha Mochi", "Three pieces", "189", "Desserts", true);

        Restaurant r5 = restaurant(2L, "Udupi Tiffin Corner", "South Indian", "Chennai", "3, Mylapore Tank Street",
                "Crisp dosas, fluffy idlis and filter coffee, served the Udupi way since 1978.", 4.3, "19", 20, img(20422138));
        item(r5, "Masala Dosa", "Potato masala, coconut chutney, sambar", "99", "Dosa", true);
        item(r5, "Ghee Podi Dosa", "Gunpowder, melted ghee", "119", "Dosa", true);
        item(r5, "Idli (3 pc)", "Soft steamed idli with sambar", "69", "Tiffin", true);
        item(r5, "Medu Vada (2 pc)", "Crisp outside, fluffy inside", "79", "Tiffin", true);
        item(r5, "Pongal", "Ghee, pepper, cashew", "89", "Tiffin", true);
        item(r5, "Filter Coffee", "Decoction coffee in a davara", "39", "Drinks", true);

        Restaurant r6 = restaurant(4L, "Sugar Lane Cafe", "Desserts", "Bengaluru", "21, Lavelle Road",
                "Cakes, crepes and coffee. Everything is baked in-house before 7 AM.", 4.5, "29", 25, img(29517897));
        item(r6, "Strawberry Crepe Cake", "Twenty thin crepes, vanilla cream", "249", "Cakes", true);
        item(r6, "New York Cheesecake", "Baked, berry compote", "229", "Cakes", true);
        item(r6, "Belgian Chocolate Brownie", "Warm, with vanilla ice cream", "179", "Brownies", true);
        item(r6, "Cold Brew", "12 hour steep, over ice", "149", "Coffee", true);
        item(r6, "Cappuccino", "Double shot", "139", "Coffee", true);

        repo.saveAll(java.util.List.of(r1, r2, r3, r4, r5, r6));
        log.info("Seeded {} demo restaurants", repo.count());
    }

    private Restaurant restaurant(Long owner, String name, String cuisine, String city, String address, String desc,
                                  double rating, String fee, int minutes, String image) {
        Restaurant r = new Restaurant();
        r.setOwnerId(owner);
        r.setName(name);
        r.setCuisine(cuisine);
        r.setCity(city);
        r.setAddress(address);
        r.setDescription(desc);
        r.setRating(rating);
        r.setDeliveryFee(new BigDecimal(fee));
        r.setAvgDeliveryMinutes(minutes);
        r.setImageUrl(image);
        return r;
    }

    private void item(Restaurant r, String name, String desc, String price, String category, boolean veg) {
        MenuItem m = new MenuItem();
        m.setRestaurant(r);
        m.setName(name);
        m.setDescription(desc);
        m.setPrice(new BigDecimal(price));
        m.setCategory(category);
        m.setVeg(veg);
        r.getMenuItems().add(m);
    }
}
