export const metadata = {
  title: "AI Fast Start · Phase 0 Diagnostic",
  description:
    "A baseline read on where your business actually sits with AI, and the first win to chase.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body style={{ margin: 0 }}>
        {children}
        <p style={{ margin: 0, padding: "24px 16px", textAlign: "center", font: "14px system-ui, sans-serif" }}>
          Made by <a href="https://benkite.au/#tinkering" style={{ color: "inherit" }}>Ben Kite</a>
        </p>
      </body>
    </html>
  );
}
