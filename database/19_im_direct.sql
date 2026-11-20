-- Additive migration. Existing business tables and data are unchanged.
CREATE TABLE im_conversation (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  direct_low BIGINT NOT NULL,
  direct_high BIGINT NOT NULL,
  last_sequence BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uk_im_direct_pair (direct_low, direct_high),
  CHECK (direct_low < direct_high),
  FOREIGN KEY (direct_low) REFERENCES org_employee(id),
  FOREIGN KEY (direct_high) REFERENCES org_employee(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE im_member (
  conversation_id BIGINT NOT NULL,
  employee_id BIGINT NOT NULL,
  read_sequence BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (conversation_id, employee_id),
  KEY idx_im_member_employee (employee_id, conversation_id),
  FOREIGN KEY (conversation_id) REFERENCES im_conversation(id),
  FOREIGN KEY (employee_id) REFERENCES org_employee(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE im_message (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  conversation_id BIGINT NOT NULL,
  message_sequence BIGINT NOT NULL,
  sender_id BIGINT NOT NULL,
  client_message_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  content_hash BINARY(32) NOT NULL,
  content VARCHAR(2000),
  sent_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  recalled_at TIMESTAMP(3),
  UNIQUE KEY uk_im_message_sequence (conversation_id, message_sequence),
  UNIQUE KEY uk_im_message_retry (conversation_id, sender_id, client_message_id),
  FOREIGN KEY (conversation_id, sender_id) REFERENCES im_member(conversation_id, employee_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
