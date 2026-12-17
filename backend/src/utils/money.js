// Amounts are stored as integer paise to avoid floating-point rounding errors.
const toPaise = (rupees) => Math.round(Number(rupees) * 100);
const toRupees = (paise) => paise / 100;
module.exports = { toPaise, toRupees };
