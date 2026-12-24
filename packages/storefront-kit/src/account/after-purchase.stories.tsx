import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { AffiliateLanding, AffiliatePortal } from "../affiliate/affiliate.js";
import {
  ContactForm,
  EmailCapture,
  LocaleSwitcher,
  PrivacyRequestPage,
} from "../components/forms.js";
import { ConsentBanner } from "../consent/banner.js";
import { OrderStatusPage } from "../orders/order-status.js";
import { WithdrawalPage } from "../orders/withdrawal.js";
import { AccountPage } from "./account.js";
import { SignInPage } from "./sign-in.js";

export default { title: "Customers" } satisfies Meta;
type Story = StoryObj;

export const Account: Story = {
  render: () => (
    <>
      <h1>Your account</h1>
      <AccountPage />
    </>
  ),
};
export const SignIn: Story = { render: () => <SignInPage nextPath="/account" /> };
export const OrderStatus: Story = { render: () => <OrderStatusPage /> };
export const Withdrawal: Story = { render: () => <WithdrawalPage contactPath="/contact" /> };
export const Affiliate: Story = { render: () => <AffiliateLanding handle="anna" /> };
export const Portal: Story = {
  render: () => (
    <>
      <h1>Affiliates</h1>
      <AffiliatePortal />
    </>
  ),
};
export const Consent: Story = { render: () => <ConsentBanner policyPath="/cookies" /> };
export const Contact: Story = { render: () => <ContactForm /> };
export const Privacy: Story = { render: () => <PrivacyRequestPage /> };
export const Capture: Story = {
  render: () => <EmailCapture benefit="10 % off your first order" source="storybook" />,
};
export const Languages: Story = { render: () => <LocaleSwitcher /> };
