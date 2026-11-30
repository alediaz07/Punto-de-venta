// Administrative records live in a separate append-only ledger.
const ADMIN_FIELDS = {
  supplier: {name:'text', contact:'optional'},
  ingredient: {name:'text', unit:'text', minimum:'quantity'},
  purchase: {supplierId:'text', ingredientId:'text', quantity:'positive', amount:'money', reference:'optional'},
  adjustment: {ingredientId:'text', delta:'delta', reason:'text'},
  expense: {name:'text', category:'text', amount:'money', reference:'optional'},
  recipe: {productId:'text', ingredientId:'text', quantity:'positive'},
  product: {productId:'text', name:'text', price:'money'}
};

function adminOperation_(input, book, operations) {
  const ledger = book.getSheetByName('Administración');
  const records = ledger ? ledger.getDataRange().getValues().slice(1).map(r=>JSON.parse(r[1])) : [];
  const productsSheet = book.getSheetByName('Productos');
  const products = productsSheet.getDataRange().getValues().slice(1)
    .map((row,index)=>({id:String(row[0]),name:row[2],price:row[3],row:index+2})).filter(p=>p.id);
  const stock = new Map();
  for (const record of records) {
    if(record.type==='purchase'||record.type==='adjustment') {
      const {ingredientId,quantity,delta} = record.data;
      stock.set(ingredientId, (stock.get(ingredientId)||0)+(quantity??delta));
    }
  }
  if(input.action==='admin.read') {
    const rows=operations.getDataRange().getValues().slice(1);
    const orders=new Map(rows.filter(r=>r[1]==='order').map(r=>[r[3],JSON.parse(r[4])]));
    const day=Utilities.formatDate(new Date(),'America/Costa_Rica','yyyy-MM-dd');
    const paidToday=rows.filter(r=>r[1]==='pay'&&Utilities.formatDate(new Date(r[0]),'America/Costa_Rica','yyyy-MM-dd')===day);
    const totals={day,paid:0,service:0,payments:0,purchases:0,expenses:0};
    for(const row of paidToday) {
      const pay=JSON.parse(row[4]);
      totals.paid+=pay.amount;
      totals.service+=orders.get(row[3])?.service||0;
      totals.payments++;
    }
    for(const r of records) if(r.day===day) {
      if(r.type==='purchase')totals.purchases+=r.data.amount;
      if(r.type==='expense')totals.expenses+=r.data.amount;
    }
    return {products,records,stock:Object.fromEntries(stock),totals};
  }
  require_(input.action==='admin.save','Acción administrativa inválida.');
  require_(/^[a-f0-9-]{36}$/.test(input.id||''),'Identificador inválido.');
  if(records.some(r=>r.id===input.id))return {saved:true};
  const fields=Object.hasOwn(ADMIN_FIELDS,input.kind)?ADMIN_FIELDS[input.kind]:null;
  require_(fields&&input.data&&typeof input.data==='object','Registro inválido.');
  const data={};
  for(const [field,kind] of Object.entries(fields)) {
    const value=input.data[field];
    if(kind==='text'||kind==='optional') {
      require_(typeof value==='string'&&value.trim().length<=120&&(kind==='optional'||value.trim()),'Revisá el campo '+field+'.');
      data[field]=value.trim();
    } else {
      const valid=typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=100000000;
      require_(valid&&(kind==='delta'?value!==0:kind==='positive'?value>0:value>=0)&&(kind!=='money'||Number.isInteger(value)),'Revisá el monto o cantidad.');
      data[field]=value;
    }
  }
  if(data.ingredientId)require_(records.some(r=>r.type==='ingredient'&&r.id===data.ingredientId),'Insumo inválido.');
  if(data.supplierId)require_(records.some(r=>r.type==='supplier'&&r.id===data.supplierId),'Proveedor inválido.');
  if(data.productId)require_(products.some(p=>p.id===data.productId),'Producto inválido.');
  if(input.kind==='adjustment')require_((stock.get(data.ingredientId)||0)+data.delta>=-1e-8,'El ajuste dejaría inventario negativo.');
  if(input.kind==='product') {
    require_(!/^[=+\-@]/.test(data.name),'El nombre empieza con un carácter no válido.');
    const product=products.find(p=>p.id===data.productId);
    productsSheet.getRange(product.row,3,1,2).setValues([[data.name,data.price]]);
  }
  const now=new Date();
  const record={id:input.id,type:input.kind,at:now.toISOString(),day:Utilities.formatDate(now,'America/Costa_Rica','yyyy-MM-dd'),data};
  const destination=ledger||book.insertSheet('Administración');
  if(!ledger)destination.appendRow(['Fecha ISO','Evento JSON']);
  destination.appendRow([record.at,JSON.stringify(record)]);
  SpreadsheetApp.flush();
  return {saved:true};
}
