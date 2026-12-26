# Pages, blog and pictures

What this page describes is in the admin, under **Store operations**, and shows in the store at once. Owners and managers can use it.

## Write a page

Open **Pages and blog**, then **Create a page**.

| Type | Where the store shows it |
|---|---|
| Blog article | On `/blog`, on the home page, and among the suggestions of other articles |
| Legal page | In the footer |
| Page | In the footer |

- A draft is visible in the admin only.
- Write it in one language or several: one tab each. A visitor finds the pages of their language only.
- The address comes from the title. If you change that of a published page, the old one leads to the new one.
- **Main picture** is shown at the top of an article, when somebody shares the page, and when another article suggests it.
- Articles with the same tags suggest each other first.
- When two people edit the same page, the second one to save is told, and loses nothing of the first.

The content is Markdown, with buttons for the usual marks. HTML is ignored. `{{returns.windowDays}}` writes the value of a setting, so a legal text never contradicts the store: see [the settings it can show](settings.md#in-a-page).

## Choose the legal pages

The store links to some pages by what they are for: the checkout to the terms of sale, the cookie banner to the cookie policy, the withdrawal form to the contact page. Publish the page, then choose it in **Used as**. A page used for the contact shows the contact form.

As long as no page has a role in the editor, the store shows the file of its code, `store/content/<language>/terms.mdx` for example. The seven files stay required, so a store never opens without its legal pages.

The version of a legal page is the day of its last change. The store keeps it with each consent and each mandate, but it does not keep the former texts: save a copy before you change them.

## Pictures

**Media library** holds the pictures of the pages. JPEG, PNG and WebP are accepted, up to 20 MB. Each one is encoded again, which removes the place and the camera, and resized to 2,560 pixels wide at most.

- **Describe** says what a picture shows, in each language. A page uses this text unless it gives its own.
- A picture that a page uses, draft included, cannot be deleted.

The files stay where the store keeps its uploads: on the server, or in the S3 bucket. Pictures of products stay on their product.

## Search engines

- A product and a category have a **Search engines** panel in their page of the admin: a title and a description per language. A page has the same two fields.
- An empty field uses the title and the text of the store.
- The sitemap lists the published pages, with their address in each language.

## Old addresses

When the address of a product, a category or a page changes, the old one leads to the new one with a permanent redirect (301), whatever the number of changes. There is nothing to do. It works within a minute.

- An address used again by something else stops redirecting.
- A product, a category or a page that is deleted or unpublished has no redirect.
