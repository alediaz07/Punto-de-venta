function setup() {
  const props = PropertiesService.getScriptProperties();
  const config = props.getProperties();
  if (!/^\d{6}$/.test(config.ADMIN_PIN || '') || !/^\d{6}$/.test(config.STAFF_PIN || '') || config.ADMIN_PIN === config.STAFF_PIN) throw Error('Definí dos PIN distintos de seis dígitos.');
  if (!config.SHEET_ID || !config.API_KEY || config.API_KEY.length < 32) throw Error('Configurá SHEET_ID y API_KEY.');
  const book = SpreadsheetApp.openById(config.SHEET_ID);
  if (!book.getSheetByName('Productos')) {
    const values = [['ID','Categoría','Producto','Precio CRC','Variantes','Receta ID'],...catalogSeed()];
    const sheet = book.insertSheet('Productos');
    sheet.getRange(1,1,values.length,6).setValues(values);
    sheet.setFrozenRows(1);
  }
  if (!book.getSheetByName('Operaciones')) book.insertSheet('Operaciones').appendRow(['Fecha ISO','Acción','Turno','ID','Datos JSON']);
  if (!book.getSheetByName('Recetas')) book.insertSheet('Recetas').appendRow(['Producto ID','Insumo','Cantidad','Unidad','Rendimiento']);
  props.setProperties({ADMIN_HASH: hash_(config.ADMIN_PIN, config.API_KEY), STAFF_HASH:hash_(config.STAFF_PIN,config.API_KEY)});
  props.deleteProperty('ADMIN_PIN');
  props.deleteProperty('STAFF_PIN');
}

function hash_(value,key) {
  return Utilities.base64Encode(Utilities.computeHmacSha256Signature(value,key));
}

function doPost(e) {
  const respond = data => ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
  let lock;
  try {
    const input = JSON.parse(e.postData.contents);
    const props = PropertiesService.getScriptProperties();
    const config = props.getProperties();
    if (!config.API_KEY || input.key !== config.API_KEY) return respond({error:'Acceso denegado.'});
    lock = LockService.getScriptLock();
    if (!lock.tryLock(7000)) return respond({error:'Caja ocupada. Intentá de nuevo.'});
    const cache = CacheService.getScriptCache();
    if (input.action === 'login') {
      if (!/^\d{6}$/.test(input.pin || '')) return respond({error:'Ingresá un PIN de seis dígitos.'});
      const now = Date.now();
      const attempts = JSON.parse(config.LOGIN_LIMIT || '{"until":0,"count":0}');
      if (now >= attempts.until) { attempts.until = now + 300000; attempts.count = 0; }
      if (attempts.count >= 10) return respond({error:'Acceso bloqueado temporalmente. Intentá en unos minutos.'});
      const digest = hash_(input.pin, config.API_KEY);
      const role = digest === config.ADMIN_HASH ? 'admin' : digest === config.STAFF_HASH ? 'colaborador' : '';
      if (!role) {
        attempts.count++;
        props.setProperty('LOGIN_LIMIT',JSON.stringify(attempts));
        return respond({error:'PIN incorrecto.'});
      }
      const token = Utilities.getUuid()+Utilities.getUuid();
      const result = operate_({action:'state'},config,role);
      cache.put('session:'+token,role,21600);
      return respond({token,...result});
    }
    const role = input.session && cache.get('session:'+input.session);
    if (!role) return respond({error:'Ingresá con tu PIN.'});
    if (input.action === 'logout') { cache.remove('session:'+input.session); return respond({}); }
    return respond(operate_(input, config,role));
  } catch (err) {
    return respond({error:err.pkMessage || 'No se pudo completar la operación.'});
  } finally {
    if (lock && lock.hasLock()) lock.releaseLock();
  }
}

function require_(condition,message) {
  if (condition) return;
  const error = Error(message);
  error.pkMessage = message;
  throw error;
}

function operate_(input,config,role) {
  const book = SpreadsheetApp.openById(config.SHEET_ID);
  const sheet = book.getSheetByName('Operaciones');
  if (String(input.action).startsWith('admin.')) {
    require_(role==='admin','Esta operación requiere acceso de administrador.');
    return adminOperation_(input,book,sheet);
  }
  const catalog = book.getSheetByName('Productos');
  const menu = catalog.getDataRange().getValues().slice(1).filter(r=>r[0]).map(
    ([id,category,name,price,variants,recipeId])=>({id:String(id),category,name,price,variants:variants?String(variants).split('|'):[],recipeId})
  );
  const rows = sheet.getDataRange().getValues().slice(1);
  const opening = rows.slice().reverse().find(r=>r[1]==='open');
  const turn = opening && opening[2];
  const current = rows.filter(r=>r[2]===turn);
  const cash = Boolean(turn && !current.some(r=>r[1]==='close'));
  const payments = new Map(current.filter(r=>r[1]==='pay').map(r=>[r[3],JSON.parse(r[4])]));
  const orders = current.filter(r=>r[1]==='order').map(r=>({...JSON.parse(r[4]),paid:payments.has(r[3])}));
  function append(action,shift,id,data) {
    sheet.appendRow([new Date().toISOString(),action,shift,id,JSON.stringify({...data,role})]);
    SpreadsheetApp.flush();
  }
  function money(n) { return Number.isSafeInteger(n) && n>=0 && n<=10000000; }
  if (input.action==='state') return {role,cash,orders,menu};
  if (input.action==='open') {
    require_(!cash && money(input.amount),'La caja ya está abierta o el monto no es válido.');
    const id = Utilities.getUuid();
    append('open',id,id,{amount:input.amount});
    return {};
  }
  require_(cash,'Abrí caja antes de continuar.');
  if (input.action==='order') {
    require_(/^[\da-f-]{36}$/.test(input.id||''),'ID inválido.');
    const existing = orders.find(o=>o.id===input.id);
    if (existing) return {order:existing};
    require_(['Mesa','Ventana','Exprés'].includes(input.channel),'Canal inválido.');
    const table = input.channel==='Mesa' ? String(input.table||'').trim() : '';
    require_(input.channel!=='Mesa'||/^[\w -]{1,20}$/.test(table),'Ingresá una mesa válida.');
    require_(Array.isArray(input.items)&&input.items.length>0&&input.items.length<=100,'Cantidad de productos inválida.');
    const items = input.items.map(item=>{
      const p = menu.find(row=>row.id===item.id);
      require_(p&&money(p.price)&&(!p.variants.length||p.variants.includes(item.variant)),'Producto o variante inválida.');
      return {id:p.id,name:p.name+(p.variants.length?' · '+item.variant:''),price:p.price};
    });
    const base = items.reduce((sum,p)=>sum+p.price,0);
    const service = input.channel==='Mesa' ? Math.round(base*.10) : 0;
    const order = {id:input.id,channel:input.channel,table,items,base,service,total:base+service};
    append('order',turn,input.id,order);
    return {order};
  }
  if (input.action==='pay') {
    const order = orders.find(o=>o.id===input.id);
    require_(order,'Comanda no encontrada.');
    if (payments.has(order.id)) return payments.get(order.id);
    require_(['Efectivo','SINPE','Tarjeta'].includes(input.method),'Método inválido.');
    const tender = input.method==='Efectivo' ? input.tender : order.total;
    require_(money(tender)&&tender>=order.total,'Monto insuficiente o inválido.');
    const payment = {method:input.method,amount:order.total,tender,change:tender-order.total};
    append('pay',turn,order.id,payment);
    return payment;
  }
  if (input.action==='close') {
    require_(money(input.amount),'Monto inválido.');
    require_(orders.every(o=>o.paid),'Hay comandas pendientes de cobro.');
    const expected=JSON.parse(opening[4]).amount+[...payments.values()].filter(p=>p.method==='Efectivo').reduce((sum,p)=>sum+p.amount,0);
    const report={expected,counted:input.amount,difference:input.amount-expected};
    append('close',turn,turn,report);
    return report;
  }
  return {error:'Acción inválida.'};
}
