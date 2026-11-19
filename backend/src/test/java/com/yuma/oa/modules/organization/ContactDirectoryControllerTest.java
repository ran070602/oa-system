package com.yuma.oa.modules.organization;

import com.yuma.oa.modules.organization.infrastructure.ContactDirectoryMapper;
import com.yuma.oa.modules.organization.interfaces.ContactDirectoryController;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ContactDirectoryControllerTest {
    private final ContactDirectoryMapper mapper = mock(ContactDirectoryMapper.class);
    private final ContactDirectoryController controller = new ContactDirectoryController(mapper);

    @Test void listPassesDepartmentAndSearchToBothQueries() {
        when(mapper.count("TECH", "E003")).thenReturn(1L);
        when(mapper.list("TECH", "E003", 20, 20)).thenReturn(List.of());
        var result = controller.list(2, 20, "TECH", "E003").data();
        assertEquals(1, result.total());
        verify(mapper).list("TECH", "E003", 20, 20);
    }

    @Test void missingEmployeeReturnsNotFound() {
        var failure = assertThrows(ResponseStatusException.class, () -> controller.detail(42));
        assertEquals(404, failure.getStatusCode().value());
    }

    @Test void overflowIsRejected() {
        var failure = assertThrows(ResponseStatusException.class, () -> controller.list(Long.MAX_VALUE, 100, null, null));
        assertEquals(400, failure.getStatusCode().value());
        verifyNoInteractions(mapper);
    }
}
