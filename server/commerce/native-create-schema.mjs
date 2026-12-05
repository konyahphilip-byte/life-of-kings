export const NATIVE_CREATE_VERSION='20261204110000_native_create_integrity';
export const NATIVE_CREATE_SCHEMA=`
CREATE TABLE IF NOT EXISTS m01_product_create_requests(
 shop_id TEXT NOT NULL REFERENCES m01_shops(id),request_id TEXT NOT NULL,
 actor_id TEXT NOT NULL REFERENCES users(id),product_id TEXT NOT NULL UNIQUE REFERENCES products(id),
 request_hash TEXT NOT NULL CHECK(length(request_hash)=64 AND request_hash NOT GLOB '*[^0-9a-f]*'),
 created_at TEXT NOT NULL,PRIMARY KEY(shop_id,request_id));
CREATE TRIGGER IF NOT EXISTS m01_product_create_no_update BEFORE UPDATE ON m01_product_create_requests
 BEGIN SELECT RAISE(ABORT,'Creation requests are immutable');END;
CREATE TRIGGER IF NOT EXISTS m01_product_create_no_delete BEFORE DELETE ON m01_product_create_requests
 BEGIN SELECT RAISE(ABORT,'Creation requests are immutable');END;
`;
