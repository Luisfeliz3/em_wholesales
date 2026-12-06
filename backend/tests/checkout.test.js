const {test} = require('node:test');
const assert = require('node:assert/strict');
process.env.STRIPE_SECRET_KEY = 'sk_test_fake_for_unit_tests';
const {orderQuantities, settlePayment} = require('../services/checkout');
test('empty cart aggregates to empty map', () => assert.equal(orderQuantities([]).size,0));
test('duplicate products aggregate quantities', () => assert.deepEqual([...orderQuantities([{product:'a',quantity:2},{product:'b',quantity:1},{product:'a',quantity:3}])],[['a',5],['b',1]]));
test('variant aggregation keeps variants separate', () => assert.deepEqual([...orderQuantities([{variantId:'a',quantity:2},{variantId:'b',quantity:3}],x=>x.variantId)],[['a',2],['b',3]]));
const order={_id:'order1',stripePaymentIntentId:'pi_test',totalPrice:12.34};
const intent={id:'pi_test',metadata:{orderId:'order1'},amount:1234,currency:'usd',status:'succeeded'};
for(const [name,patch] of Object.entries({order:{metadata:{orderId:'other'}},intent:{id:'pi_other'},amount:{amount:1233},currency:{currency:'eur'}})){
 test('settlement ignores mismatched '+name,async()=>assert.equal(await settlePayment(order,{...intent,...patch}),order));
}
