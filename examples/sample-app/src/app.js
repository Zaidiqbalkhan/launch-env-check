// Sample app: every variable read here is documented in ../.env.example
const databaseUrl = process.env.DATABASE_URL;
const apiBaseUrl = process.env.API_BASE_URL;

console.log("Sample app configured:", Boolean(databaseUrl), Boolean(apiBaseUrl));
