# Bộ docs kickoff V1 – Kho phụ tùng / Sửa chữa / Bán hàng / Duyệt chi

Gói này dùng để copy vào repo GitHub và làm nền cho Codex build dự án.

## Cấu trúc
- `docs/01-scope-v1.md`
- `docs/02-module-architecture.md`
- `docs/03-workflow-state-machine.md`
- `docs/04-data-dictionary.md`
- `docs/05-transaction-matrix.md`
- `docs/06-permission-matrix.md`
- `docs/07-wireframe-notes.md`
- `docs/08-implementation-roadmap.md`
- `docs/09-uat-checklist.md`
- `docs/10-technology-direction.md`
- `prompts/01-bootstrap-project.md`

## Cách dùng đề xuất
1. Tạo repo GitHub mới.
2. Copy nguyên thư mục `docs/` và `prompts/` vào repo.
3. Dùng `prompts/01-bootstrap-project.md` để giao việc cho Codex dựng khung dự án.
4. Sau khi bootstrap xong, tiếp tục dùng các file trong `docs/` để giao Codex làm từng module nhỏ.

## Nguyên tắc
- Không giao cho Codex làm cả hệ thống trong một lần.
- Mỗi prompt chỉ nên làm 1 module hoặc 1 lát cắt nhỏ.
- Mỗi lần code xong phải có acceptance criteria rõ ràng và test trước khi đi tiếp.
