import { amountUnits, unitsAmount } from '../../src/lib/debtAllocation'

describe('debt allocation decimal handling', () => {
  test('handles Arabic digits and decimal separator exactly', () => {
    expect(amountUnits(' ١٢٣٫٤٥٦٧ ')).toBe(1234567)
    expect(amountUnits('0.0001')).toBe(1)
    expect(unitsAmount(1234567)).toBe('123.4567')
  })
  test.each(['', '-1', '1e3', 'NaN', 'Infinity', '1.00001', '100000000', '1,000'])('rejects invalid amount %s', value => {
    expect(amountUnits(value)).toBeNull()
  })
  test('keeps remainder calculations and maximum precision exact', () => {
    expect(unitsAmount(amountUnits('3000')! - amountUnits('1000.0001')!)).toBe('1999.9999')
    expect(unitsAmount(amountUnits('99999999.9999')!)).toBe('99999999.9999')
  })
})
