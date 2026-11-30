import { ExternalLink } from 'lucide-react';

export function Footer() {
  return (
    <footer className="app-footer">
      <a href="https://github.com/ajayg2808" target="_blank" rel="noopener noreferrer">
        <ExternalLink size={16} aria-hidden="true" />
        <span>Created by <strong>ajayg2808</strong></span>
      </a>
      <a href="https://github.com/ajayg2808/My-Planner" target="_blank" rel="noopener noreferrer">
        <ExternalLink size={16} aria-hidden="true" />
        <span>GitHub repository</span>
      </a>
    </footer>
  );
}