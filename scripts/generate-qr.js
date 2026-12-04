const path = require("node:path");
const QRCode = require("qrcode");

const siteUrl = process.argv[2];

if (!siteUrl) {
  console.error("Usage: npm run qr -- https://your-site-name.netlify.app");
  process.exit(1);
}

let parsedUrl;
try {
  parsedUrl = new URL(siteUrl);
} catch {
  console.error("Enter the full public Netlify site URL.");
  process.exit(1);
}

if (parsedUrl.protocol !== "https:") {
  console.error("Enter your public HTTPS site URL, for example https://retreat.netlify.app");
  process.exit(1);
}

const outputPath = path.join(__dirname, "..", "registration-qr.png");

QRCode.toFile(outputPath, parsedUrl.toString(), {
  errorCorrectionLevel: "H",
  margin: 2,
  width: 1200,
  color: {
    dark: "#080638",
    light: "#FFFFFF",
  },
})
  .then(() => {
    console.log(`QR code saved to ${outputPath}`);
    console.log(`It opens ${parsedUrl.toString()}`);
  })
  .catch((error) => {
    console.error("Could not create QR code:", error.message);
    process.exitCode = 1;
  });
