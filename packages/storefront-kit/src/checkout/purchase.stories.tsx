import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { CartDrawer, CartButton, CartPage } from "../components/cart.js";
import { Checkout as CheckoutFlow, OrderConfirmation } from "./checkout.js";

export default { title: "Purchase" } satisfies Meta;
type Story = StoryObj;

export const Cart: Story = {
  render: () => (
    <>
      <h1>Your cart</h1>
      <CartPage />
    </>
  ),
};
export const Drawer: Story = {
  render: () => (
    <>
      <CartButton />
      <CartDrawer />
    </>
  ),
};
export const Checkout: Story = {
  render: () => (
    <>
      <h1>Checkout</h1>
      <CheckoutFlow paymentMethods={["Visa", "PayPal"]} termsPath="/terms" />
    </>
  ),
};
export const Confirmation: Story = { render: () => <OrderConfirmation /> };
