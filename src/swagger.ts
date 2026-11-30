import swaggerJsdoc from "swagger-jsdoc";
import {
  swaggerParameters,
  swaggerResponses,
  swaggerSchemas,
} from "./swagger-components";

const options: swaggerJsdoc.OAS3Options = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "teman-ngobrol-api",
      version: "1.0.0",
      description:
        "Teman Ngobrol API — Hybrid auth (email OTP + password + optional PIN), user management, addresses, promotions, billing, and file upload",
    },
    servers: [
      {
        url: "http://localhost:8006",
        description: "Development",
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
          description: "Enter your JWT access token",
        },
      },
      parameters: swaggerParameters,
      responses: swaggerResponses,
      schemas: {
        ...swaggerSchemas,
        User: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            email: { type: "string", format: "email" },
            fullName: { type: "string" },
            isEmailVerified: { type: "boolean" },
            pinPolicy: { type: "string", enum: ["ALWAYS", "NEW_DEVICE"] },
            avatarUrl: { type: "string", nullable: true },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" },
          },
          required: ["id", "email", "createdAt", "updatedAt"],
        },
      },
    },
    security: [
      {
        bearerAuth: [],
      },
    ],
    tags: [
      {
        name: "Health",
        description: "API health check endpoints",
      },
      {
        name: "Auth",
        description: "Authentication and authorization endpoints",
      },
      { name: "Geo", description: "Wilayah untuk dropdown berantai" },
      {
        name: "Addresses",
        description: "Buku alamat pengguna (opsional di profil)",
      },
      { name: "Checkout", description: "Checkout: Order, voucher, bayar" },
      {
        name: "Discounts (admin)",
        description: "Diskon",
      },
      {
        name: "Vouchers (admin)",
        description: "Voucher berkode",
      },
      {
        name: "Invoices",
        description: "Invoice dan PDF-nya",
      },
      {
        name: "Orders (admin)",
        description: "Dashboard Pesanan: Order, Payment, Invoice",
      },
    ],
  },
  apis: ["./src/modules/**/*.router.ts", "./src/modules/**/*.openapi.ts"],
};

export const swaggerSpec = swaggerJsdoc(options);
