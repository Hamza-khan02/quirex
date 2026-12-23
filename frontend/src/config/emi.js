// Home loan maths for the EMI calculator.
//
// EMI = P × r × (1 + r)^n / ((1 + r)^n − 1)
//   P  amount borrowed
//   r  monthly interest rate (yearly rate / 12 / 100)
//   n  number of monthly payments (years × 12)
// With no interest, the loan is simply split into n equal payments.
export const calculateEmi = ({ price, downPaymentPercent, yearlyRate, years }) => {
  const principal = Math.max(price * (1 - downPaymentPercent / 100), 0);
  const months = Math.max(Math.round(years * 12), 1);
  const monthlyRate = yearlyRate / 12 / 100;

  const emi =
    monthlyRate > 0
      ? (principal * monthlyRate * (1 + monthlyRate) ** months) / ((1 + monthlyRate) ** months - 1)
      : principal / months;
  const totalPayment = emi * months;

  return {
    downPayment: price - principal,
    principal,
    emi,
    totalPayment,
    totalInterest: totalPayment - principal,
    months,
  };
};
