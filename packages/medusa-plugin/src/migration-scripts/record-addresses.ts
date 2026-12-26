import type { ExecArgs } from "@medusajs/framework/types";
import { REDIRECTS_MODULE } from "../modules/redirects";
import type RedirectsModuleService from "../modules/redirects/service";
import { AddressBook } from "../services/redirects/address-book";

/** Record the addresses the catalog has before the first of them changes. */
export default async function recordAddresses({ container }: ExecArgs): Promise<void> {
  const addressBook = new AddressBook(
    container,
    container.resolve<RedirectsModuleService>(REDIRECTS_MODULE),
  );
  await addressBook.record("PRODUCT");
  await addressBook.record("CATEGORY");
}
