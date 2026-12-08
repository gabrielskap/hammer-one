-- Encerra a nomenclatura da fase piloto nos textos visíveis. Só altera o perfil protegido se o texto original não foi personalizado.
UPDATE hammer_one.profiles
SET name = 'Administração', description = 'Gerencia acessos, estrutura e operações do Hammer One.'
WHERE id = 'admin' AND name = 'Administração do piloto';
