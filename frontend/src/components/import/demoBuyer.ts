export function fakeBuyer(index: number) {
  return {
    name: '',
    ic: `000000-00-${String(index + 1).padStart(4, '0')}`,
    phone: '+60 00-000 0000',
    age: 30,
    grossMonthlyIncomeRm: 8000,
    monthlyCommitmentsRm: 2000,
    propertiesOwned: 0
  }
}
