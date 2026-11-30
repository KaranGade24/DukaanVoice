import Customer from "../../models/Customer.js";
import Sale from "../../models/Sale.js";
import {
  escapeRegex,
  paginationMeta,
  parsePagination,
  resolveShop,
  serviceError,
} from "../inventory/inventory.shared.js";

const normalizePhoneKey = (phone) => {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 7 ? digits : null;
};

const outstandingByCustomer = async (shopId, customerIds) => {
  if (!customerIds.length) return new Map();
  const totals = await Sale.aggregate([
    {
      $match: {
        shopId,
        customerId: { $in: customerIds },
        paymentMethod: "UDHAR",
      },
    },
    {
      $group: {
        _id: "$customerId",
        amountMinor: {
          $sum: {
            $max: [0, { $ifNull: ["$balanceDueMinor", "$totalMinor"] }],
          },
        },
      },
    },
  ]);
  return new Map(
    totals.map((row) => [row._id.toString(), Math.round(row.amountMinor) / 100]),
  );
};

const shopOutstandingSummary = async (shopId) => {
  const rows = await Sale.aggregate([
    {
      $match: {
        shopId,
        customerId: { $ne: null },
        paymentMethod: "UDHAR",
      },
    },
    {
      $group: {
        _id: "$customerId",
        amountMinor: {
          $sum: {
            $max: [0, { $ifNull: ["$balanceDueMinor", "$totalMinor"] }],
          },
        },
      },
    },
    { $match: { amountMinor: { $gt: 0 } } },
  ]);
  const totalMinor = rows.reduce((sum, row) => sum + row.amountMinor, 0);
  return {
    totalOutstanding: Math.round(totalMinor) / 100,
    customersWithBalance: rows.length,
    customerIdsWithBalance: rows.map((row) => row._id),
  };
};

const shape = (customer, outstandingBalance = 0) => ({
  id: customer._id.toString(),
  name: customer.name,
  phone: customer.phone || "",
  outstandingBalance,
  createdAt: customer.createdAt,
});

export const listCustomers = async (userId, query) => {
  const shopId = await resolveShop(userId);
  const summary = await shopOutstandingSummary(shopId);
  const filter = { shopId };
  if (query.search) {
    const term = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [{ name: term }, { phone: term }];
  }
  if (query.filter === "withBalance") {
    filter._id = { $in: summary.customerIdsWithBalance };
  }
  const { page, limit, skip } = parsePagination(query);
  const [customers, total] = await Promise.all([
    Customer.find(filter)
      .select("name phone createdAt")
      .sort({ name: 1, _id: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Customer.countDocuments(filter),
  ]);
  const balances = await outstandingByCustomer(
    shopId,
    customers.map((customer) => customer._id),
  );
  return {
    items: customers.map((customer) =>
      shape(customer, balances.get(customer._id.toString()) || 0),
    ),
    summary: {
      totalOutstanding: summary.totalOutstanding,
      customersWithBalance: summary.customersWithBalance,
    },
    pagination: paginationMeta(page, limit, total),
  };
};

export const createCustomer = async (userId, input) => {
  const shopId = await resolveShop(userId);
  const phone = input.phone.trim();
  const phoneKey = normalizePhoneKey(phone);
  try {
    const customer = await Customer.create({
      shopId,
      name: input.name,
      phone,
      phoneKey,
      createdBy: userId,
    });
    return shape(customer);
  } catch (error) {
    if (error.code === 11000 && phoneKey)
      throw serviceError(
        409,
        "CUSTOMER_PHONE_EXISTS",
        "A customer with this phone number already exists",
      );
    throw error;
  }
};

export const updateCustomer = async (userId, customerId, input) => {
  const shopId = await resolveShop(userId);
  const update = {};
  if (input.name !== undefined) update.name = input.name.trim();
  if (input.phone !== undefined) {
    const phone = input.phone.trim();
    update.phone = phone;
    update.phoneKey = normalizePhoneKey(phone);
  }
  try {
    const customer = await Customer.findOneAndUpdate(
      { _id: customerId, shopId },
      { $set: update },
      { returnDocument: "after" },
    ).lean();
    if (!customer)
      throw serviceError(404, "CUSTOMER_NOT_FOUND", "Customer not found");
    const balances = await outstandingByCustomer(shopId, [customer._id]);
    return shape(customer, balances.get(customer._id.toString()) || 0);
  } catch (error) {
    if (error.code === 11000)
      throw serviceError(
        409,
        "CUSTOMER_PHONE_EXISTS",
        "A customer with this phone number already exists",
      );
    throw error;
  }
};

export const getCustomerDetails = async (userId, customerId) => {
  const shopId = await resolveShop(userId);
  const customer = await Customer.findOne({ _id: customerId, shopId }).lean();
  if (!customer)
    throw serviceError(404, "CUSTOMER_NOT_FOUND", "Customer not found");
  const [balances, purchases, unpaidSales] = await Promise.all([
    outstandingByCustomer(shopId, [customer._id]),
    Sale.find({ shopId, customerId: customer._id })
      .select("saleNumber totalMinor balanceDueMinor paymentMethod createdAt")
      .sort({ createdAt: -1 })
      .limit(25)
      .lean(),
    Sale.find({
      shopId,
      customerId: customer._id,
      paymentMethod: "UDHAR",
      $expr: {
        $gt: [{ $ifNull: ["$balanceDueMinor", "$totalMinor"] }, 0],
      },
    })
      .select("saleNumber totalMinor balanceDueMinor creditPayments createdAt")
      .sort({ createdAt: -1 })
      .lean(),
  ]);
  const shapeSaleSummary = (sale) => ({
    id: sale._id.toString(),
    saleNumber: sale.saleNumber,
    total: sale.totalMinor / 100,
    balanceDue:
      (sale.balanceDueMinor ??
        (sale.paymentMethod === "UDHAR" ? sale.totalMinor : 0)) / 100,
    paymentMethod: sale.paymentMethod || "UDHAR",
    createdAt: sale.createdAt,
  });
  return {
    ...shape(customer, balances.get(customer._id.toString()) || 0),
    unpaidBills: unpaidSales.map((sale) => ({
      ...shapeSaleSummary(sale),
      creditPaymentsCount: (sale.creditPayments || []).length,
    })),
    recentPurchases: purchases.map(shapeSaleSummary),
  };
};
