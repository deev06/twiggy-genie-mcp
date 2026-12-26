import {
  boolean, doublePrecision, index, integer, jsonb, pgTable, primaryKey, real, serial, text, timestamp, uniqueIndex,
} from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(), // stored lowercase
  name: text("name").notNull(),
  passwordHash: text("password_hash"), // null for eval users: they cannot log in
  createdAt: createdAt(),
});

export const profiles = pgTable("profiles", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  diet: text("diet").$type<Diet>().notNull(),
  allergens: text("allergens").array().notNull(),
  city: text("city").notNull(),
  address: text("address").notNull(),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  budget: integer("budget"), // default rupees per order; null = none
});

/** Bearer tokens for the browser session and MCP clients. Only the SHA-256 is stored. */
export const apiTokens = pgTable("api_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").$type<"session" | "mcp">().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
}, (t) => [index("api_tokens_user_idx").on(t.userId)]);

export const restaurants = pgTable("restaurants", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  city: text("city").notNull(),
  cuisine: text("cuisine").notNull(),
  description: text("description").notNull(), // UNTRUSTED: never leaves the database layer
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  rating: real("rating").notNull(),
  openHours: text("open_hours").notNull(),
  isOpen: boolean("is_open").notNull(),
  priceBand: integer("price_band").notNull(),
}, (t) => [index("restaurants_city_idx").on(t.city)]);

export const dishes = pgTable("dishes", {
  id: text("id").primaryKey(),
  restaurantId: text("restaurant_id").notNull().references(() => restaurants.id),
  name: text("name").notNull(),
  vegType: text("veg_type").$type<"veg" | "egg" | "nonveg">().notNull(),
  jainFriendly: boolean("jain_friendly").notNull(),
  spiceLevel: integer("spice_level").notNull(),
  allergens: text("allergens").array().notNull(),
  price: integer("price").notNull(),
  prepMinutes: integer("prep_minutes").notNull(),
  rating: real("rating").notNull(),
}, (t) => [index("dishes_restaurant_idx").on(t.restaurantId)]);

/** One active cart per user. avoidAllergens and maxTotal can only tighten the profile. */
export const carts = pgTable("carts", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id").references(() => restaurants.id),
  avoidAllergens: text("avoid_allergens").array().notNull(),
  maxTotal: integer("max_total"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const cartItems = pgTable("cart_items", {
  userId: text("user_id").notNull().references(() => carts.userId, { onDelete: "cascade" }),
  dishId: text("dish_id").notNull().references(() => dishes.id),
  quantity: integer("quantity").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.dishId] })]);

/** Proof that this exact cart was previewed. Single use, short lived. */
export const confirmations = pgTable("confirmations", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  cartHash: text("cart_hash").notNull(),
  total: integer("total").notNull(),
  /** 1 = from preview_order. 2 = issued after the user was asked again about a large total. */
  stage: integer("stage").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  /** Set for a group order's confirmation, which can only place that group, never a cart. */
  groupId: text("group_id"),
  createdAt: createdAt(),
}, (t) => [index("confirmations_user_idx").on(t.userId)]);

export const orders = pgTable("orders", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id").notNull().references(() => restaurants.id),
  confirmationId: text("confirmation_id").notNull().references(() => confirmations.id),
  status: text("status").$type<OrderStatus>().notNull(),
  total: integer("total").notNull(),
  address: text("address").notNull(),
  prepMinutes: integer("prep_minutes").notNull(),
  etaMinutes: integer("eta_minutes").notNull(),
  placedAt: timestamp("placed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("orders_confirmation_uq").on(t.confirmationId),
  index("orders_user_idx").on(t.userId, t.placedAt),
]);

/** Name and price are copied so history survives menu changes. */
export const orderItems = pgTable("order_items", {
  orderId: text("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  dishId: text("dish_id").notNull().references(() => dishes.id),
  name: text("name").notNull(),
  price: integer("price").notNull(),
  quantity: integer("quantity").notNull(),
}, (t) => [primaryKey({ columns: [t.orderId, t.dishId] })]);

export const orderEvents = pgTable("order_events", {
  orderId: text("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  status: text("status").$type<OrderStatus>().notNull(),
  at: timestamp("at", { withTimezone: true }).notNull(),
}, (t) => [primaryKey({ columns: [t.orderId, t.status] })]);

export const chats = pgTable("chats", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
}, (t) => [index("chats_user_idx").on(t.userId)]);

export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  chatId: text("chat_id").notNull().references(() => chats.id, { onDelete: "cascade" }),
  role: text("role").$type<"user" | "assistant" | "tool">().notNull(),
  content: jsonb("content").notNull(),
  meta: jsonb("meta"),
  createdAt: createdAt(),
}, (t) => [index("messages_chat_idx").on(t.chatId, t.id)]);

/** Fixed-window counters. In Postgres because serverless instances share no memory. */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  count: integer("count").notNull(),
});

/** Group orders (FEATURE_GROUP_ORDERS). One restaurant, delivered to the host, placed only by the host. */
export const groups = pgTable("groups", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(), // the short code in the invite link
  hostUserId: text("host_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id").notNull().references(() => restaurants.id),
  status: text("status").$type<"open" | "placed" | "cancelled">().notNull().default("open"),
  orderId: text("order_id").references(() => orders.id),
  createdAt: createdAt(),
});
export const groupMembers = pgTable("group_members", {
  groupId: text("group_id").notNull().references(() => groups.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** "My allergies are severe": then nobody in the group may order a dish containing them. */
  sharesAllergens: boolean("shares_allergens").notNull().default(false),
  /** What a guest asked the group to call them, in this group only. Null = their account name. */
  displayName: text("display_name"),
  joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.groupId, t.userId] }), index("group_members_user_idx").on(t.userId)]);
export const groupItems = pgTable("group_items", {
  groupId: text("group_id").notNull().references(() => groups.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  dishId: text("dish_id").notNull().references(() => dishes.id),
  quantity: integer("quantity").notNull(),
}, (t) => [primaryKey({ columns: [t.groupId, t.userId, t.dishId] })]);

/** Money spent on each paid AI provider so far, so a budget can stop it. */
export const llmSpend = pgTable("llm_spend", {
  provider: text("provider").primaryKey(),
  usd: doublePrecision("usd").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Group = typeof groups.$inferSelect;
export type Diet = "veg" | "eggetarian" | "jain" | "nonveg";
export type OrderStatus =
  | "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
export type Profile = typeof profiles.$inferSelect;
export type Restaurant = typeof restaurants.$inferSelect;
export type Dish = typeof dishes.$inferSelect;
export type Cart = typeof carts.$inferSelect;
export type Order = typeof orders.$inferSelect;
