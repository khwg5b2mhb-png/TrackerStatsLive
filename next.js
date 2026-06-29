git init
git add .
git commit -m "Initial Next.js sports dashboard"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/sports-dashboard.git
git push -u origin main
npm install
npm run dev
ESPN_BASE_URL=https://site.api.espn.com/apis/site/v2/sports
ODDS_PROVIDER_URL=your_odds_api_endpoint
ODDS_PROVIDER_KEY=your_api_key
APP_BASE_URL=http://localhost:3000

