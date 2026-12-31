const DESK_KEY = 'beatrice-desk';
const DESK_WALLS = { day: '#F5F4F2', evening: '#1D1C23' };

const currentDesk = () => (document.documentElement.dataset.desk === 'evening' ? 'evening' : 'day');

const setDesk = (name) => {
  const desk = name === 'evening' ? 'evening' : 'day';
  document.documentElement.dataset.desk = desk;
  document.querySelector('meta[name="theme-color"]').content = DESK_WALLS[desk];
};

try {
  setDesk(localStorage.getItem(DESK_KEY));
} catch (e) {
  setDesk('day');
}
