import type { MigrationFn } from 'umzug';
import type { QueryInterface } from 'sequelize';

/**
 * Initial schema. See PROJECT_CONTEXT.md §5 for the documented design.
 * Money = NUMERIC, timestamps = TIMESTAMPTZ, business dates = DATE (IST).
 */
export const up: MigrationFn<QueryInterface> = async ({ context: qi }) => {
  await qi.sequelize.query(`
    -- ---------- enums ----------
    CREATE TYPE order_status AS ENUM ('PENDING','IN_PROGRESS','COMPLETED','CANCELLED');
    CREATE TYPE payment_status AS ENUM ('UNPAID','PARTIALLY_PAID','PAID');
    CREATE TYPE payment_method AS ENUM ('CASH','UPI','CARD','BANK_TRANSFER','OTHER');
    CREATE TYPE payment_type AS ENUM ('PAYMENT','REFUND');
    CREATE TYPE unit_type AS ENUM ('GLASS','KULHAD','BOWL','CUP','LITRE','ML','KG','GRAM','PIECE','PACKET');
    CREATE TYPE split_type AS ENUM ('EQUAL_ALL_ACTIVE','SELECTED');
    CREATE TYPE history_type AS ENUM ('CREATED','STATUS','PAYMENT','EDIT','NOTE');
    CREATE TYPE order_source AS ENUM ('QR','ADMIN');

    -- ---------- admins ----------
    CREATE TABLE admins (
      id SERIAL PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      email VARCHAR(150) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT true,
      last_login_at TIMESTAMPTZ NULL,
      password_changed_at TIMESTAMPTZ NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    -- ---------- shop settings (singleton) ----------
    CREATE TABLE shop_settings (
      id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      shop_name VARCHAR(120) NOT NULL,
      shop_name_prefix VARCHAR(60) NULL,
      tagline VARCHAR(200) NULL,
      tagline_gu VARCHAR(200) NULL,
      promise_text VARCHAR(200) NULL,
      promise_subtext VARCHAR(200) NULL,
      highlights JSONB NOT NULL DEFAULT '[]'::jsonb,
      trust_line VARCHAR(200) NULL,
      logo_url VARCHAR(500) NULL,
      logo_public_id VARCHAR(255) NULL,
      contacts JSONB NOT NULL DEFAULT '[]'::jsonb,
      address TEXT NULL,
      address_gu TEXT NULL,
      map_url VARCHAR(500) NULL,
      currency CHAR(3) NOT NULL DEFAULT 'INR',
      currency_symbol VARCHAR(5) NOT NULL DEFAULT '₹',
      timezone VARCHAR(50) NOT NULL DEFAULT 'Asia/Kolkata',
      ordering_enabled BOOLEAN NOT NULL DEFAULT true,
      order_prefix VARCHAR(10) NOT NULL DEFAULT 'ORD',
      public_order_url VARCHAR(300) NOT NULL,
      default_split_type split_type NOT NULL DEFAULT 'EQUAL_ALL_ACTIVE',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    -- ---------- catalog ----------
    CREATE TABLE product_categories (
      id SERIAL PRIMARY KEY,
      name VARCHAR(80) NOT NULL UNIQUE,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE products (
      id SERIAL PRIMARY KEY,
      category_id INTEGER NOT NULL REFERENCES product_categories(id) ON DELETE RESTRICT,
      name VARCHAR(120) NOT NULL,
      name_gu VARCHAR(120) NULL,
      description TEXT NULL,
      is_featured BOOLEAN NOT NULL DEFAULT false,
      image_url VARCHAR(500) NULL,
      image_public_id VARCHAR(255) NULL,
      price NUMERIC(10,2) NOT NULL CHECK (price >= 0),
      unit_type unit_type NOT NULL,
      unit_label VARCHAR(40) NOT NULL,
      litres_per_unit NUMERIC(10,3) NULL CHECK (litres_per_unit IS NULL OR litres_per_unit >= 0),
      qty_step NUMERIC(10,3) NOT NULL DEFAULT 1 CHECK (qty_step > 0),
      min_qty NUMERIC(10,3) NOT NULL DEFAULT 1 CHECK (min_qty > 0),
      max_qty NUMERIC(10,3) NULL CHECK (max_qty IS NULL OR max_qty > 0),
      track_stock BOOLEAN NOT NULL DEFAULT true,
      stock_quantity NUMERIC(10,3) NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
      low_stock_threshold NUMERIC(10,3) NULL,
      is_available BOOLEAN NOT NULL DEFAULT true,
      sort_order INTEGER NOT NULL DEFAULT 0,
      deleted_at TIMESTAMPTZ NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX products_category_idx ON products(category_id);
    CREATE INDEX products_available_idx ON products(is_available, deleted_at);

    CREATE TABLE product_price_history (
      id SERIAL PRIMARY KEY,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      old_price NUMERIC(10,2) NULL,
      new_price NUMERIC(10,2) NOT NULL,
      reason VARCHAR(200) NULL,
      changed_by_admin_id INTEGER NULL REFERENCES admins(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX product_price_history_product_idx ON product_price_history(product_id, created_at DESC);

    -- ---------- orders ----------
    CREATE TABLE order_counters (
      business_date DATE PRIMARY KEY,
      last_seq INTEGER NOT NULL
    );

    CREATE TABLE orders (
      id BIGSERIAL PRIMARY KEY,
      order_number VARCHAR(30) NOT NULL UNIQUE,
      customer_name VARCHAR(80) NOT NULL,
      customer_mobile VARCHAR(10) NOT NULL,
      device_token_hash CHAR(64) NULL,
      idempotency_key UUID NOT NULL UNIQUE,
      subtotal NUMERIC(12,2) NOT NULL CHECK (subtotal >= 0),
      discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
      total_amount NUMERIC(12,2) NOT NULL CHECK (total_amount >= 0),
      amount_paid NUMERIC(12,2) NOT NULL DEFAULT 0,
      total_milk_litres NUMERIC(10,3) NOT NULL DEFAULT 0,
      status order_status NOT NULL DEFAULT 'PENDING',
      payment_status payment_status NOT NULL DEFAULT 'UNPAID',
      source order_source NOT NULL DEFAULT 'QR',
      customer_note VARCHAR(300) NULL,
      admin_note TEXT NULL,
      placed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      business_date DATE NOT NULL,
      completed_at TIMESTAMPTZ NULL,
      cancelled_at TIMESTAMPTZ NULL,
      cancel_reason VARCHAR(300) NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT orders_discount_le_subtotal CHECK (discount_amount <= subtotal)
    );
    CREATE INDEX orders_business_date_idx ON orders(business_date);
    CREATE INDEX orders_status_idx ON orders(status);
    CREATE INDEX orders_payment_status_idx ON orders(payment_status);
    CREATE INDEX orders_mobile_idx ON orders(customer_mobile);
    CREATE INDEX orders_mobile_number_idx ON orders(customer_mobile, order_number);
    CREATE INDEX orders_device_idx ON orders(device_token_hash);
    CREATE INDEX orders_placed_at_idx ON orders(placed_at DESC);

    CREATE TABLE order_items (
      id BIGSERIAL PRIMARY KEY,
      order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
      product_name VARCHAR(120) NOT NULL,
      unit_label VARCHAR(40) NOT NULL,
      unit_price NUMERIC(10,2) NOT NULL CHECK (unit_price >= 0),
      quantity NUMERIC(10,3) NOT NULL CHECK (quantity > 0),
      line_total NUMERIC(12,2) NOT NULL CHECK (line_total >= 0),
      litres_per_unit NUMERIC(10,3) NULL,
      milk_litres NUMERIC(10,3) NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX order_items_order_idx ON order_items(order_id);
    CREATE INDEX order_items_product_idx ON order_items(product_id);

    CREATE TABLE order_status_history (
      id BIGSERIAL PRIMARY KEY,
      order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      change_type history_type NOT NULL,
      from_value VARCHAR(50) NULL,
      to_value VARCHAR(50) NULL,
      details JSONB NULL,
      note VARCHAR(500) NULL,
      changed_by_admin_id INTEGER NULL REFERENCES admins(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX order_status_history_order_idx ON order_status_history(order_id, created_at);

    CREATE TABLE payments (
      id BIGSERIAL PRIMARY KEY,
      order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
      type payment_type NOT NULL DEFAULT 'PAYMENT',
      amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
      method payment_method NOT NULL,
      reference VARCHAR(100) NULL,
      received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      business_date DATE NOT NULL,
      note VARCHAR(300) NULL,
      recorded_by_admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE RESTRICT,
      is_void BOOLEAN NOT NULL DEFAULT false,
      voided_at TIMESTAMPTZ NULL,
      voided_by_admin_id INTEGER NULL REFERENCES admins(id) ON DELETE SET NULL,
      void_reason VARCHAR(300) NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX payments_order_idx ON payments(order_id);
    CREATE INDEX payments_business_date_idx ON payments(business_date);

    -- ---------- partners & expenses ----------
    CREATE TABLE partners (
      id SERIAL PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      mobile VARCHAR(10) NULL,
      joining_date DATE NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT true,
      deactivated_at DATE NULL,
      notes TEXT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE expense_categories (
      id SERIAL PRIMARY KEY,
      name VARCHAR(80) NOT NULL UNIQUE,
      is_active BOOLEAN NOT NULL DEFAULT true,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE expenses (
      id SERIAL PRIMARY KEY,
      title VARCHAR(150) NOT NULL,
      amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
      paid_by_partner_id INTEGER NOT NULL REFERENCES partners(id) ON DELETE RESTRICT,
      category_id INTEGER NOT NULL REFERENCES expense_categories(id) ON DELETE RESTRICT,
      expense_date DATE NOT NULL,
      description TEXT NULL,
      receipt_url VARCHAR(500) NULL,
      receipt_public_id VARCHAR(255) NULL,
      split_type split_type NOT NULL,
      is_void BOOLEAN NOT NULL DEFAULT false,
      void_reason VARCHAR(300) NULL,
      voided_at TIMESTAMPTZ NULL,
      created_by_admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE RESTRICT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX expenses_date_idx ON expenses(expense_date);
    CREATE INDEX expenses_paid_by_idx ON expenses(paid_by_partner_id);
    CREATE INDEX expenses_category_idx ON expenses(category_id);

    CREATE TABLE expense_shares (
      id SERIAL PRIMARY KEY,
      expense_id INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
      partner_id INTEGER NOT NULL REFERENCES partners(id) ON DELETE RESTRICT,
      share_amount NUMERIC(12,2) NOT NULL CHECK (share_amount >= 0),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT expense_shares_unique UNIQUE (expense_id, partner_id)
    );
    CREATE INDEX expense_shares_partner_idx ON expense_shares(partner_id);

    CREATE TABLE partner_settlements (
      id SERIAL PRIMARY KEY,
      from_partner_id INTEGER NOT NULL REFERENCES partners(id) ON DELETE RESTRICT,
      to_partner_id INTEGER NOT NULL REFERENCES partners(id) ON DELETE RESTRICT,
      amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
      settlement_date DATE NOT NULL,
      payment_method payment_method NOT NULL,
      notes VARCHAR(500) NULL,
      is_void BOOLEAN NOT NULL DEFAULT false,
      void_reason VARCHAR(300) NULL,
      created_by_admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE RESTRICT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT partner_settlements_distinct CHECK (from_partner_id <> to_partner_id)
    );
    CREATE INDEX partner_settlements_date_idx ON partner_settlements(settlement_date);
    CREATE INDEX partner_settlements_from_idx ON partner_settlements(from_partner_id);
    CREATE INDEX partner_settlements_to_idx ON partner_settlements(to_partner_id);
  `);
};

export const down: MigrationFn<QueryInterface> = async ({ context: qi }) => {
  await qi.sequelize.query(`
    DROP TABLE IF EXISTS partner_settlements, expense_shares, expenses, expense_categories, partners,
      payments, order_status_history, order_items, orders, order_counters,
      product_price_history, products, product_categories, shop_settings, admins CASCADE;
    DROP TYPE IF EXISTS order_status, payment_status, payment_method, payment_type, unit_type,
      split_type, history_type, order_source;
  `);
};
