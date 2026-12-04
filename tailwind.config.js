const config = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,md}',
    './components/**/*.{js,ts,jsx,tsx,md}',
    './lib/**/*.{js,ts,jsx,tsx,md}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Changa', 'sans-serif'],
      },
      colors: {
        navy: '#0B1B35',
        burgundy: '#612446',
        cream: '#FCE2D3',
        gold: '#E8C2C1',
      },
    },
  },
  plugins: [],
};

export default config;
