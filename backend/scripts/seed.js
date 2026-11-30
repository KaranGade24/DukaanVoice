import bcrypt from "bcrypt";
import mongoose from "mongoose";
import { connectDatabase } from "../config/database.js";
import "../config/env.js";
import Category from "../models/Category.js";
import Customer from "../models/Customer.js";
import Product from "../models/Product.js";
import Sale from "../models/Sale.js";
import Shop from "../models/Shop.js";
import StockMovement from "../models/StockMovement.js";
import Supplier from "../models/Supplier.js";
import User from "../models/User.js";
import { initializeDefaultCategories } from "../modules/categories/category.service.js";

const DEMO_EMAIL = process.env.SEED_DEMO_EMAIL || "demo@dukaanvoice.in";
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || "Demo@1234";

const SEED_PRODUCTS = [
  {
    category: "Grocery",
    name: "Aashirvaad Atta 5kg",
    sku: "ASH-ATTA-5K",
    barcode: "8901725121112",
    unit: "pack",
    sellingPrice: 285,
    purchasePrice: 248,
    quantity: 28,
    minimumStock: 8,
  },
  {
    category: "Grocery",
    name: "Tata Salt 1kg",
    sku: "TATA-SALT-1K",
    barcode: "8904043901015",
    unit: "pack",
    sellingPrice: 28,
    purchasePrice: 23,
    quantity: 45,
    minimumStock: 15,
  },
  {
    category: "Grocery",
    name: "Fortune Sunlite Oil 1L",
    sku: "FORT-OIL-1L",
    barcode: "8901317500112",
    unit: "litre",
    sellingPrice: 145,
    purchasePrice: 128,
    quantity: 22,
    minimumStock: 10,
  },
  {
    category: "Grocery",
    name: "Toor Dal Premium 1kg",
    sku: "DAL-TOOR-1K",
    barcode: "8909000100101",
    unit: "kg",
    sellingPrice: 165,
    purchasePrice: 142,
    quantity: 4,
    minimumStock: 10,
  },
  {
    category: "Dairy",
    name: "Amul Taaza Milk 500ml",
    sku: "AMUL-MILK-500",
    barcode: "8901262010016",
    unit: "pack",
    sellingPrice: 27,
    purchasePrice: 24,
    quantity: 30,
    minimumStock: 12,
  },
  {
    category: "Dairy",
    name: "Amul Butter 100g",
    sku: "AMUL-BTR-100",
    barcode: "8901262010207",
    unit: "pcs",
    sellingPrice: 58,
    purchasePrice: 51,
    quantity: 18,
    minimumStock: 6,
  },
  {
    category: "Beverages",
    name: "Tata Tea Gold 250g",
    sku: "TATA-TEA-250",
    barcode: "8901052010110",
    unit: "pack",
    sellingPrice: 160,
    purchasePrice: 138,
    quantity: 16,
    minimumStock: 6,
  },
  {
    category: "Snacks",
    name: "Parle-G Gold Biscuit 100g",
    sku: "PRL-GOLD-100",
    barcode: "8901719110016",
    unit: "pack",
    sellingPrice: 10,
    purchasePrice: 8.5,
    quantity: 64,
    minimumStock: 20,
  },
  {
    category: "Snacks",
    name: "Maggi Masala 70g",
    sku: "MAG-MAS-70",
    barcode: "8901058000115",
    unit: "pack",
    sellingPrice: 14,
    purchasePrice: 12,
    quantity: 3,
    minimumStock: 15,
  },
  {
    category: "Household",
    name: "Surf Excel Easy Wash 1kg",
    sku: "SURF-EW-1K",
    barcode: "8901030654321",
    unit: "pack",
    sellingPrice: 132,
    purchasePrice: 114,
    quantity: 14,
    minimumStock: 5,
  },
];

const SEED_SUPPLIERS = [
  {
    supplierName: "Mahalaxmi Wholesale Traders",
    contactPerson: "Suresh Agarwal",
    phoneNumber: "9822011223",
    businessName: "Mahalaxmi FMCG Distributors",
    address: { city: "Pune", state: "Maharashtra", pincode: "411037" },
  },
  {
    supplierName: "Sahyadri Dairy & Foods",
    contactPerson: "Prakash Mane",
    phoneNumber: "9823044556",
    businessName: "Sahyadri Cold Chain",
    address: { city: "Pune", state: "Maharashtra", pincode: "411002" },
  },
];

const SEED_CUSTOMERS = [
  { name: "Rajesh Sharma", phone: "9811122334" },
  { name: "Sunita Deshmukh", phone: "9822233445" },
  { name: "Amit Kulkarni", phone: "9833344556" },
  { name: "Meena Joshi", phone: "9844455667" },
];

const seed = async () => {
  await connectDatabase();

  let user = await User.findOne({ email: DEMO_EMAIL.toLowerCase() });
  if (!user) {
    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);
    user = await User.create({
      fullName: "Ramesh Patil",
      email: DEMO_EMAIL.toLowerCase(),
      passwordHash,
      accountStatus: "active",
    });
    console.log(`Created demo user: ${user.email}`);
  } else {
    console.log(`Using existing demo user: ${user.email}`);
  }

  let shop = await Shop.findOne({ userId: user._id });
  if (!shop) {
    shop = await Shop.create({
      shopName: "Samarth Kirana Stores",
      businessType: "grocery",
      city: "Pune",
      userId: user._id,
    });
    console.log(`Created demo shop: ${shop.shopName}`);
  }

  await initializeDefaultCategories(shop._id);
  const categories = await Category.find({ shopId: shop._id, isActive: true }).lean();
  const categoryByName = new Map(categories.map((cat) => [cat.name, cat._id]));
  const fallbackCategoryId = categories[0]?._id;

  const seededProducts = [];
  for (const item of SEED_PRODUCTS) {
    let product = await Product.findOne({ shopId: shop._id, sku: item.sku });
    if (!product) {
      product = await Product.create({
        shopId: shop._id,
        categoryId: categoryByName.get(item.category) || fallbackCategoryId,
        name: item.name,
        sku: item.sku,
        barcode: item.barcode,
        unit: item.unit,
        sellingPrice: item.sellingPrice,
        purchasePrice: item.purchasePrice,
        quantity: item.quantity,
        minimumStock: item.minimumStock,
      });
      await StockMovement.create({
        shopId: shop._id,
        productId: product._id,
        type: "OPENING_STOCK",
        previousQuantity: 0,
        changedQuantity: item.quantity,
        newQuantity: item.quantity,
        unit: item.unit,
        reason: "Demo seed opening stock",
        reference: "SEED-OPENING",
        performedBy: user._id,
      });
    }
    seededProducts.push(product);
  }
  console.log(`Ensured ${seededProducts.length} products exist.`);

  for (const item of SEED_SUPPLIERS) {
    const exists = await Supplier.exists({
      shopId: shop._id,
      phoneNumber: item.phoneNumber,
    });
    if (!exists) {
      await Supplier.create({
        ...item,
        shopId: shop._id,
        createdBy: user._id,
        updatedBy: user._id,
      });
    }
  }
  console.log(`Ensured ${SEED_SUPPLIERS.length} suppliers exist.`);

  const customers = [];
  for (const item of SEED_CUSTOMERS) {
    const phoneKey = item.phone.replace(/\D/g, "");
    let customer = await Customer.findOne({ shopId: shop._id, phoneKey });
    if (!customer) {
      customer = await Customer.create({
        shopId: shop._id,
        name: item.name,
        phone: item.phone,
        phoneKey,
        createdBy: user._id,
      });
    }
    customers.push(customer);
  }
  console.log(`Ensured ${customers.length} customers exist.`);

  const existingSalesCount = await Sale.countDocuments({ shopId: shop._id });
  if (existingSalesCount === 0 && seededProducts.length >= 4 && customers.length >= 2) {
    const [atta, salt, oil, milk] = seededProducts;
    const [rajesh, sunita] = customers;

    const buildLine = (product, qty) => {
      const unitPriceMinor = Math.round(product.sellingPrice * 100);
      const purchaseCostMinor = Math.round((product.purchasePrice || 0) * 100);
      return {
        productId: product._id,
        productName: product.name,
        sku: product.sku,
        quantity: qty,
        unit: product.unit,
        unitPriceMinor,
        purchaseCostMinor,
        lineTotalMinor: unitPriceMinor * qty,
      };
    };

    const now = Date.now();
    const cashLines = [buildLine(atta, 1), buildLine(salt, 2)];
    const cashTotal = cashLines.reduce((sum, l) => sum + l.lineTotalMinor, 0);

    const upiLines = [buildLine(oil, 1), buildLine(milk, 2)];
    const upiTotal = upiLines.reduce((sum, l) => sum + l.lineTotalMinor, 0);

    const udhar1Lines = [buildLine(atta, 2), buildLine(oil, 1)];
    const udhar1Total = udhar1Lines.reduce((sum, l) => sum + l.lineTotalMinor, 0);

    const udhar2Lines = [buildLine(salt, 3), buildLine(milk, 4)];
    const udhar2Total = udhar2Lines.reduce((sum, l) => sum + l.lineTotalMinor, 0);

    await Sale.insertMany([
      {
        shopId: shop._id,
        saleNumber: `SAL-SEED-${new mongoose.Types.ObjectId().toString().toUpperCase()}`,
        items: cashLines,
        subtotalMinor: cashTotal,
        discountMinor: 0,
        totalMinor: cashTotal,
        amountReceivedMinor: cashTotal,
        changeMinor: 0,
        balanceDueMinor: 0,
        paymentMethod: "CASH",
        createdBy: user._id,
        createdAt: new Date(now - 3 * 3600_000),
      },
      {
        shopId: shop._id,
        customerId: rajesh._id,
        customerName: rajesh.name,
        customerPhone: rajesh.phone,
        saleNumber: `SAL-SEED-${new mongoose.Types.ObjectId().toString().toUpperCase()}`,
        items: upiLines,
        subtotalMinor: upiTotal,
        discountMinor: 0,
        totalMinor: upiTotal,
        amountReceivedMinor: upiTotal,
        changeMinor: 0,
        balanceDueMinor: 0,
        paymentMethod: "UPI",
        createdBy: user._id,
        createdAt: new Date(now - 2 * 3600_000),
      },
      {
        shopId: shop._id,
        customerId: rajesh._id,
        customerName: rajesh.name,
        customerPhone: rajesh.phone,
        saleNumber: `SAL-SEED-${new mongoose.Types.ObjectId().toString().toUpperCase()}`,
        items: udhar1Lines,
        subtotalMinor: udhar1Total,
        discountMinor: 0,
        totalMinor: udhar1Total,
        amountReceivedMinor: 0,
        changeMinor: 0,
        balanceDueMinor: udhar1Total - 20000,
        creditPayments: [
          {
            amountMinor: 20000,
            receivedBy: user._id,
            receivedAt: new Date(now - 30 * 60_000),
          },
        ],
        paymentMethod: "UDHAR",
        createdBy: user._id,
        createdAt: new Date(now - 24 * 3600_000),
      },
      {
        shopId: shop._id,
        customerId: sunita._id,
        customerName: sunita.name,
        customerPhone: sunita.phone,
        saleNumber: `SAL-SEED-${new mongoose.Types.ObjectId().toString().toUpperCase()}`,
        items: udhar2Lines,
        subtotalMinor: udhar2Total,
        discountMinor: 0,
        totalMinor: udhar2Total,
        amountReceivedMinor: 0,
        changeMinor: 0,
        balanceDueMinor: udhar2Total,
        paymentMethod: "UDHAR",
        createdBy: user._id,
        createdAt: new Date(now - 5 * 3600_000),
      },
    ]);
    console.log("Seeded 4 sample sales (including Udhar Khata bills).");
  } else {
    console.log(`Skipped sample sales (${existingSalesCount} sales already exist).`);
  }

  console.log("\nDemo Login Credentials:");
  console.log(`  Email:    ${DEMO_EMAIL}`);
  console.log(`  Password: ${DEMO_PASSWORD}`);
};

seed()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => null);
  });
