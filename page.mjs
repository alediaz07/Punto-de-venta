export const page = String.raw`<!doctype html><html lang="es"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>PK Manager · Pollos Karen</title>
<style>
:root{font-family:system-ui;color:#231d19;background:#f6f3ee}*{box-sizing:border-box}body{margin:0}header{background:#211b19;color:white;padding:16px 24px;display:flex;justify-content:space-between;align-items:center}header strong{letter-spacing:.11em}main{max-width:1250px;margin:auto;padding:24px}h1,h2,p{margin:0 0 12px}button,input,select{font:inherit;border-radius:9px;border:1px solid #d1c5bb;padding:11px;background:white;color:inherit}button{cursor:pointer;font-weight:650}button.primary{background:#a91f19;color:white;border-color:#a91f19}button:disabled{opacity:.5}section,aside{background:#fff;border:1px solid #e6ddd3;border-radius:14px;padding:18px}#login{max-width:390px;margin:10vh auto}form{display:grid;gap:12px}#message{margin:12px 0;color:#9a2019;min-height:24px}[hidden]{display:none!important}.layout{display:grid;grid-template-columns:2fr 1fr;gap:16px}.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px}#products{display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:10px}#products button{text-align:left;min-height:68px}small{display:block;color:#695b52}li{margin:8px 0}#ticket{display:none}@media(max-width:720px){.layout{grid-template-columns:1fr}}@media print{@page{size:80mm auto;margin:4mm}body>*{display:none!important}#ticket{display:block!important;width:72mm;white-space:pre-wrap;font:14px monospace;color:black}}
</style>
<header><strong>POLLOS KAREN · PK MANAGER</strong><button id="logout" hidden>Salir</button></header>
<main><div id="message" role="status"></div><section id="login"><h1>Ingresar al punto de venta</h1><form id="loginForm"><label for="pin">PIN de acceso</label><input id="pin" required type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off"><button class="primary">Ingresar</button></form></section>
<div id="work" hidden><div class="row"><strong id="role"></strong><button id="cash"></button><button id="refresh">Actualizar</button></div>
<div class="layout"><section><h2>Catálogo</h2><div id="tabs" class="row"></div><div id="products"></div></section>
<aside><h2>Comanda</h2><div class="row"><select id="channel" aria-label="Canal"><option>Mesa</option><option>Ventana</option><option>Exprés</option></select><input id="table" placeholder="Número de mesa" aria-label="Número de mesa"></div><ul id="cart"></ul><p id="total"></p><button id="save" class="primary">Guardar comanda</button></aside></div>
<section style="margin-top:16px"><h2>Comandas del turno</h2><div id="orders"></div></section></div></main><pre id="ticket"></pre>
<script>
const el = id => document.getElementById(id);
const crc = x => '₡'+Number(x).toLocaleString('es-CR');
let state={}, category='', cart=[], saving=false, draftId=crypto.randomUUID();
let pendingOrder;
const printingEnabled = false;
const adminPanel=document.createElement('section');
adminPanel.hidden=true;
el('work').append(adminPanel);
const adminModules={
  product:['Catálogo',{productId:['Producto','products'],name:['Nombre'],price:['Precio CRC','number']}],
  ingredient:['Inventario',{name:['Insumo'],unit:['Unidad'],minimum:['Stock mínimo','number']}],
  adjustment:['Ajustes',{ingredientId:['Insumo','ingredient'],delta:['Entrada (+) o salida (−)','number'],reason:['Motivo']}],
  recipe:['Recetas',{productId:['Producto','products'],ingredientId:['Insumo','ingredient'],quantity:['Cantidad por unidad vendida','number']}],
  supplier:['Proveedores',{name:['Nombre'],contact:['Contacto opcional']}],
  purchase:['Compras',{supplierId:['Proveedor','supplier'],ingredientId:['Insumo','ingredient'],quantity:['Cantidad','number'],amount:['Total CRC','number'],reference:['Referencia opcional']}],
  expense:['Gastos',{name:['Descripción'],category:['Categoría'],amount:['Total CRC','number'],reference:['Referencia opcional']}],
  report:['Reporte diario'],
  audit:['Auditoría']
};
let adminTab='product';
let adminDraft;
async function renderAdmin(){
  const snapshot=await api('admin.read');
  const {products,records,stock,totals}=snapshot;
  const [title,fields]=adminModules[adminTab];
  const heading=document.createElement('h2');heading.textContent=title;
  const nav=document.createElement('div');nav.className='row';
  for(const [key,[label]] of Object.entries(adminModules)) nav.append(button(label,async()=>{adminTab=key;await renderAdmin();}));
  const list=document.createElement('ul');
  const show=text=>{const li=document.createElement('li');li.textContent=text;list.append(li);};
  adminPanel.replaceChildren(heading,nav,list);
  const resolve=id=>products.find(p=>p.id===id)?.name||records.find(r=>r.id===id)?.data.name||id;
  if(adminTab==='report') {
    show(totals.day+' · Costa Rica');
    show('Cobros: '+crc(totals.paid)+' · Servicio: '+crc(totals.service)+' · Pagos: '+totals.payments);
    show('Compras: '+crc(totals.purchases)+' · Gastos: '+crc(totals.expenses));
  } else if(adminTab==='product') {
    for(const product of products)show(product.name+' · '+crc(product.price));
  } else {
    for(const r of records.filter(r=>adminTab==='audit'||r.type===adminTab).slice(-50).reverse()) {
      const values=Object.entries(r.data).map(([k,v])=>k.endsWith('Id')?resolve(v):typeof v==='number'&&k==='amount'?crc(v):v).join(' · ');
      const balance=adminTab==='ingredient'?' · Existencia registrada: '+(stock[r.id]||0)+' '+r.data.unit:'';
      show((adminTab==='audit'?r.at+' · '+(adminModules[r.type]?.[0]||r.type)+' · ':'')+values+balance);
    }
  }
  if(!fields)return;
  const form=document.createElement('form');
  for(const [key,[label,type]] of Object.entries(fields)) {
    const wrapper=document.createElement('label');wrapper.textContent=label+' ';
    const input=document.createElement(type&&type!=='number'?'select':'input');
    input.name=key; input.required=!label.endsWith('opcional');
    if(input.tagName==='SELECT'){
      const options=type==='products'?products:records.filter(r=>r.type===type).map(r=>({id:r.id,name:r.data.name}));
      input.append(new Option('Seleccionar',''),...options.map(o=>new Option(o.name,o.id)));
    } else if(type==='number'){input.type='number';input.step='any';}
    else input.maxLength=120;
    wrapper.append(input);form.append(wrapper);
  }
  const submit=document.createElement('button');submit.textContent='Guardar';submit.className='primary';form.append(submit);
  form.onsubmit=run(async()=>{
    if(submit.disabled)return;
    const data=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,fields[k][1]==='number'?Number(v):v]));
    const signature=JSON.stringify({kind:adminTab,data});
    if(adminDraft?.signature!==signature)adminDraft={signature,id:crypto.randomUUID()};
    submit.disabled=true;
    try {
      await api('admin.save',{id:adminDraft.id,kind:adminTab,data});
      adminDraft=undefined;
      await refresh();
      await renderAdmin();
      error('Registro guardado.');
    } finally {submit.disabled=false;}
  });
  adminPanel.insertBefore(form,list);
}
const error = message => { el('message').textContent=message || ''; };
async function api(action, data={}) {
  const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...data})});
  const result=await r.json();
  if(result.error) {
    const failure=new Error(result.error);
    failure.confirmed=r.ok;
    throw failure;
  }
  return result;
}
const run = fn => async e => { e?.preventDefault(); error(); try { await fn(e); } catch(err) { error(err.message); } };
function button(label, fn) {const b=document.createElement('button');b.textContent=label;b.onclick=run(fn);return b;}
function showCart(){
  el('channel').disabled=Boolean(pendingOrder);
  el('table').disabled=Boolean(pendingOrder);
  el('products').querySelectorAll('button').forEach(b=>b.disabled=Boolean(pendingOrder));
  el('cart').replaceChildren(...cart.map((p,i)=>{const li=document.createElement('li');li.append(p.name+' · '+crc(p.price)+' ',button('Quitar',()=>{cart.splice(i,1);showCart();}));return li;}));
  const base=cart.reduce((n,p)=>n+p.price,0);
  el('total').textContent='Total '+crc(base+(el('channel').value==='Mesa'?Math.round(base*.10):0))+(el('channel').value==='Mesa'?' · incluye 10%':'');
  el('table').hidden=el('channel').value!=='Mesa';
  el('cart').querySelectorAll('button').forEach(b=>b.disabled=Boolean(pendingOrder));
  el('save').disabled=!cart.length||!state.cash||saving;
  el('save').textContent=saving?'Guardando…':pendingOrder?'Reintentar comanda':printingEnabled?'Guardar e imprimir':'Guardar comanda';
}
function print(order, copy=false){
  el('ticket').textContent=['POLLOS KAREN',copy?'COPIA DE COMANDA':'COMANDA DE COCINA',order.id,order.channel+' '+order.table,...order.items.map(p=>p.name)].join('\n');
  window.print();
}
function render(){
  el('login').hidden=true; el('work').hidden=false; el('logout').hidden=false;
  el('role').textContent=state.role==='admin'?'Administración':'Colaborador';
  if(state.role==='admin'&&!el('admin-toggle')){
    const toggle=button('Módulos administrativos',async()=>{
      if(!adminPanel.hidden){adminPanel.hidden=true;return;}
      await renderAdmin();
      adminPanel.hidden=false;
      adminPanel.scrollIntoView({block:'start'});
    });
    toggle.id='admin-toggle';
    el('refresh').after(toggle);
  }
  el('cash').textContent=state.cash?'Cerrar caja':'Abrir caja';
  el('cash').onclick=run(async()=>{const amount=prompt(state.cash?'Efectivo contado en colones':'Fondo inicial en colones');if(amount===null)return;if(!/^\d+$/.test(amount))throw Error('Ingresá un monto entero.');const result=await api(state.cash?'close':'open',{amount:Number(amount)});await refresh();if(result.expected!==undefined)error('Efectivo esperado: '+crc(result.expected)+' · diferencia: '+crc(result.difference));});
  category ||= state.menu[0].category;
  el('tabs').replaceChildren(...[...new Set(state.menu.map(p=>p.category))].map(c=>button(c,()=>{category=c;render();})));
  el('products').replaceChildren(...state.menu.filter(p=>p.category===category).map(p=>{
    const b=button(p.name+' · '+crc(p.price),()=>{
      if(p.variants.length){const index=prompt(p.variants.map((x,i)=>(i+1)+'. '+x).join('\n'));if(index===null)return;const variant=p.variants[Number(index)-1];if(!variant)throw Error('Seleccioná un sabor válido.');cart.push({...p,variant,name:p.name+' · '+variant});}
      else cart.push(p);
      showCart();
    });return b;
  }));
  el('orders').replaceChildren(...state.orders.map(o=>{
    const div=document.createElement('div');div.className='row';
    div.append(o.channel+' '+o.table+' · '+crc(o.total)+' · '+(o.paid?'Pagada':'Pendiente'));
    if(printingEnabled)div.append(button('Reimprimir',()=>print(o,true)));
    if(!o.paid)div.append(button('Cobrar',async()=>{const selection=prompt('Forma de pago: 1 Efectivo, 2 SINPE, 3 Tarjeta');if(selection===null)return;const method=['Efectivo','SINPE','Tarjeta'][Number(selection)-1];if(!method)throw Error('Seleccioná un método válido.');const tender=method==='Efectivo'?prompt('Monto recibido',o.total):o.total;if(tender===null)return;const result=await api('pay',{id:o.id,method,tender:Number(tender)});await refresh();if(result.change)error('Vuelto: '+crc(result.change));}));
    return div;
  }));
  showCart();
}
async function refresh(){state=await api('state');render();}
el('loginForm').onsubmit=run(async()=>{const pin=el('pin').value;el('pin').value='';state=await api('login',{pin});render();});
el('channel').onchange=showCart;
el('refresh').onclick=run(refresh);
el('logout').onclick=run(async()=>{await api('logout');location.reload();});
el('save').onclick=run(async()=>{
  if(saving)return;
  const table=el('table').value.trim();
  const channel=el('channel').value;
  if(!pendingOrder && channel==='Mesa' && !/^[\w -]{1,20}$/.test(table))throw Error('Ingresá una mesa válida.');
  pendingOrder ||= {id:draftId,channel,table,items:cart.map(({id,variant})=>({id,variant}))};
  saving=true;
  showCart();
  try {
    const result=await api('order',pendingOrder);
    pendingOrder=undefined;
    cart=[];
    draftId=crypto.randomUUID();
    await refresh();
    if(printingEnabled)print(result.order);
    else error('Comanda guardada.');
  } catch (failure) {
    if(failure.confirmed)pendingOrder=undefined;
    throw failure;
  } finally {
    saving=false;
    showCart();
  }
});
api('state').then(data=>{state=data;render();}).catch(()=>{});
</script></html>`;
