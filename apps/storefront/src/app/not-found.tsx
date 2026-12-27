import "@modulerjs/storefront/styles.css";

/** An address that belongs to no language of the store. */
export default function RootNotFound() {
  return (
    <html lang="en">
      <body>
        <main className="narrow">
          <h1>404</h1>
          <p>
            <a href="/">Home</a>
          </p>
        </main>
      </body>
    </html>
  );
}
