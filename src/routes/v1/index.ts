import { Router } from "express";
import { container } from "tsyringe";
import { AuthRouter } from "../../modules/auth/auth.router";
import { GeoRouter } from "../../modules/geo/geo.router";
import { AddressRouter } from "../../modules/address/address.router";
import { EventRouter } from "../../modules/event/event.router";
import { MerchandiseRouter } from "../../modules/merchandise/merchandise.router";
import { CategoryRouter } from "../../modules/category/category.router";
import { CampusRouter } from "../../modules/campus/campus.router";
import { ArticleRouter } from "../../modules/article/article.router";
import { ProductRouter } from "../../modules/product/product.router";
import {
  DiscountRouter,
  PromotionRouter,
  VoucherRouter,
} from "../../modules/promotion/promotion.router";
import { PayRouter } from "../../modules/billing/pay.router";
import { CheckoutRouter } from "../../modules/billing/checkout.router";
import { InvoiceRouter } from "../../modules/billing/invoice.router";
import { OrderRouter } from "../../modules/billing/order.router";
import {
  MockGateway,
  PAYMENT_GATEWAY,
} from "../../modules/billing/payment-gateway";
import { UploadRouter } from "../../modules/upload/upload.router";
import { UserRouter } from "../../modules/user/user.router";

container.register(PAYMENT_GATEWAY, { useClass: MockGateway });

const v1Router = Router();

v1Router.use("/auth", container.resolve(AuthRouter).getRouter());
v1Router.use("/users", container.resolve(UserRouter).getRouter());
v1Router.use("/upload", container.resolve(UploadRouter).getRouter());
v1Router.use("/geo", container.resolve(GeoRouter).getRouter());
v1Router.use("/addresses", container.resolve(AddressRouter).getRouter());
v1Router.use("/events", container.resolve(EventRouter).getRouter());
v1Router.use("/merchandise", container.resolve(MerchandiseRouter).getRouter());
v1Router.use("/products", container.resolve(ProductRouter).getRouter());
v1Router.use("/categories", container.resolve(CategoryRouter).getRouter());
v1Router.use("/campuses", container.resolve(CampusRouter).getRouter());
v1Router.use("/articles", container.resolve(ArticleRouter).getRouter());
v1Router.use("/discounts", container.resolve(DiscountRouter).getRouter());
v1Router.use("/vouchers", container.resolve(VoucherRouter).getRouter());
v1Router.use("/promotions", container.resolve(PromotionRouter).getRouter());
v1Router.use("/checkout", container.resolve(CheckoutRouter).getRouter());
v1Router.use("/pay", container.resolve(PayRouter).getRouter());
v1Router.use("/orders", container.resolve(OrderRouter).getRouter());
v1Router.use("/invoices", container.resolve(InvoiceRouter).getRouter());

export default v1Router;
