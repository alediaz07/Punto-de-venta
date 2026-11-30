const categories = {
  Desayunos: [
    ['Pinto con huevo y salchichas',1500],['Torta de huevo, salchichón y tortilla',1500],
    ['Empanada',1250,['Pollo','Carne']],['Empanada',1000,['Frijol','Pinto','Papa']],
    ['Gallos de salchichón',1000],['Desayuno completo',2500],
    ['Sándwich de jamón',1000],['Sándwich de carne mechada',1000]
  ],
  Casados: [
    ['Fajitas mixtas',3000],['Chuleta',3000],['Pollo frito',3000],
    ['Pollo a la plancha',3000],['Carne mechada',3000],['Pescado empanizado',3000],['Chifrijo',2500]
  ],
  Refrescos: [
    ['Café',500],['Café con leche',800],['Chocolate',1000],['Gaseosa',1000],
    ['Tropical',1000],['Jugo',800,['Naranja','Manzana']],['Hi-C té de limón',800]
  ],
  'Comida rápida': [
    ['Perros calientes',1500],['Salchipapas',1500],['Doraditas',1000],['Tacos',2500],
    ['Papas',1500],['2 piezas de pollo',2500],['5 alitas',2000],['Nuggets de pollo',2000]
  ],
  'Plato del día': [['Plato del día con té frío',2500]]
};
export const menu = Object.entries(categories).flatMap(([category, items], group) =>
  items.map(([name, price, variants=[]], index) => ({
    id: `${group+1}-${index+1}`, category, name, price, variants, recipeId: ''
  }))
);
