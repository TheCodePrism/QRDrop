import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { App } from '../../src/app/App';

describe('App shell', () => {
  it('renders the QD-Vision Lab header and experimental status', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'QD-Vision Lab' })).toBeTruthy();
    expect(screen.getByText(/v0\.1\.0-proposal/i)).toBeTruthy();
  });

  it('navigates between lab views', () => {
    render(<App />);
    const generatorButton = screen.getByRole('button', { name: 'Generator' });
    fireEvent.click(generatorButton);
    expect(screen.getByRole('heading', { name: 'Optical Symbol Generator' })).toBeTruthy();
    expect(generatorButton.getAttribute('aria-current')).toBe('page');
  });
});
