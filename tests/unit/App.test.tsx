import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { App } from '../../src/app/App';

describe('App shell', () => {
  it('opens directly to the QRDrop Optical File Transfer UI', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'QRDrop' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Optical File Transfer' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send File' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Receive File' })).toBeTruthy();
  });

  it('toggles Lab Tools and navigates to Generator', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Lab Tools' }));
    const generatorButton = screen.getByRole('button', { name: 'Generator' });
    fireEvent.click(generatorButton);
    expect(screen.getByRole('heading', { name: 'Optical Symbol Generator' })).toBeTruthy();
    expect(generatorButton.getAttribute('aria-current')).toBe('page');
  });
});
