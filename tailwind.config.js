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
        navy: '#252422',
        burgundy: '#EB5E28',
        cream: '#ECE8DF',
        gold: '#CCC5B9',
      },
    },
  },
  plugins: [],
};

export default config;
