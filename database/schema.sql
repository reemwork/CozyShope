CREATE DATABASE IF NOT EXISTS cozy_shop
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE cozy_shop;

CREATE TABLE IF NOT EXISTS waiting_list (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  customer_name VARCHAR(80) NOT NULL,
  phone CHAR(10) NOT NULL,
  guests TINYINT UNSIGNED NOT NULL,
  preferred_time TIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_waiting_guests CHECK (guests BETWEEN 1 AND 20)
);

CREATE TABLE IF NOT EXISTS contact_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  first_name VARCHAR(50) NOT NULL,
  last_name VARCHAR(50) NOT NULL,
  gender ENUM('female', 'male') NOT NULL,
  mobile CHAR(10) NOT NULL,
  date_of_birth DATE NOT NULL,
  email VARCHAR(254) NOT NULL,
  language ENUM('arabic', 'english', 'french') NOT NULL,
  subject ENUM('general', 'order', 'feedback', 'other') NOT NULL,
  message VARCHAR(1000) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS orders (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  customer_name VARCHAR(80) NOT NULL,
  phone CHAR(10) NOT NULL,
  total_sar DECIMAL(8,2) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS order_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_id BIGINT UNSIGNED NOT NULL,
  product_name VARCHAR(80) NOT NULL,
  quantity TINYINT UNSIGNED NOT NULL,
  unit_price_sar DECIMAL(6,2) NOT NULL,
  milk_type ENUM('regular', 'skimmed', 'coconut') NULL,
  cup_type ENUM('paper', 'ceramic') NULL,
  CONSTRAINT fk_order_items_order FOREIGN KEY (order_id)
    REFERENCES orders(id) ON DELETE CASCADE,
  CONSTRAINT chk_order_quantity CHECK (quantity BETWEEN 1 AND 10)
);
